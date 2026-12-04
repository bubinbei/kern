"""Integrity gates must reject stale, linked or unsafe resources, without touching profiles."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
from bundle_manifest import BINARIES, manifest, verify


class BundleTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(temp.cleanup)
        root = Path(temp.name)
        source = root / "source"
        source.mkdir()
        hooks = root / "empty-hooks"
        hooks.mkdir()
        uplot = source / "third_party/uplot-1.6.32"
        uplot.mkdir(parents=True)
        for name in ("uPlot.iife.min.js", "uPlot.min.css"):
            (uplot / name).write_text("/* synthetic resource */\n", encoding="utf8")
        for name in ("Cargo.toml", "Cargo.lock", "rust-toolchain.toml"):
            (source / name).write_text("# synthetic input\n", encoding="utf8")
        subprocess.run(["git", "init", "--quiet"], cwd=source, check=True)
        subprocess.run(["git", "add", "."], cwd=source, check=True)
        subprocess.run(["git", "-c", "user.name=KERN test", "-c", "user.email=test@example.invalid",
                        "-c", "commit.gpgSign=false", "-c", f"core.hooksPath={hooks}",
                        "commit", "--quiet", "-m", "Synthetic fixture"],
                       cwd=source, check=True)
        cls.enterClassContext(patch("bundle_manifest.ROOT", source))
        cls.fixtures = root
        cls.source = source

    def setUp(self):
        self.bundle = Path(self.enterContext(tempfile.TemporaryDirectory(dir=self.fixtures)))
        self.resources = set(BINARIES.values()) | {'plugins/backup/kern-recorder.exe','plugins/charts/plugin.json'}
        for rel in self.resources:
            p=self.bundle/rel;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(b'own synthetic fixture')
        self.original=self.bundle/'data/profile/keep.json';self.original.parent.mkdir(parents=True);self.original.write_bytes(b'private profile sentinel')
        self.value=manifest(self.bundle,self.resources)
        self.save()

    def save(self):
        (self.bundle/'manifest.json').write_text(json.dumps(self.value),encoding='utf8')

    def test_only_explicit_resources_are_shipped(self):
        self.assertNotIn('data/profile/keep.json',self.value['files'])
        self.assertTrue(verify(self.bundle,check_source=True)['passed'])
        self.assertEqual(self.original.read_bytes(),b'private profile sentinel')

    def test_changed_or_missing_resource_refuses(self):
        p=self.bundle/'kern-core.exe';content=p.read_bytes();p.write_bytes(bytes([content[0]^1])+content[1:])
        with self.assertRaises(ValueError):verify(self.bundle)
        p.unlink()
        with self.assertRaises(ValueError):verify(self.bundle)

    def test_changed_toolchain_or_embedded_chart_asset_invalidates_source_check(self):
        for rel in ("rust-toolchain.toml", "third_party/uplot-1.6.32/uPlot.iife.min.js",
                    "third_party/uplot-1.6.32/uPlot.min.css"):
            with self.subTest(rel=rel):
                path = self.source / rel
                before = path.read_bytes()
                try:
                    path.write_bytes(before + b"changed")
                    with self.assertRaisesRegex(ValueError, "source differs"):
                        verify(self.bundle, check_source=True)
                finally:
                    path.write_bytes(before)

    def test_manifest_paths_cannot_escape_or_alias(self):
        for name in ['../outside','/outside','C:/outside','a\\b','plugins/../kern-core.exe','./kern-core.exe','plugins//item']:
            self.value['files'][name]={'bytes':1,'sha256':'0'*64};self.save()
            with self.assertRaises(ValueError):verify(self.bundle)
            del self.value['files'][name]
        self.value['files']['KERN-CORE.EXE']=self.value['files']['kern-core.exe'];self.save()
        with self.assertRaises(ValueError):verify(self.bundle)

    def test_unknown_schema_and_absent_required_component_refuse(self):
        self.value['schema']=99;self.save()
        with self.assertRaises(ValueError):verify(self.bundle)
        self.value['schema']=2;del self.value['files']['kern-ui-host.exe'];self.save()
        with self.assertRaises(ValueError):verify(self.bundle)
