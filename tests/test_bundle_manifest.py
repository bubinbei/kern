"""Integrity gates must reject stale, linked or unsafe resources, without touching profiles."""
import json
from pathlib import Path
import sys
import unittest
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
from bundle_manifest import BINARIES, ROOT, manifest, verify


class BundleTests(unittest.TestCase):
    def setUp(self):
        self.bundle = ROOT/'target/qa'/('bundle-unit-'+uuid.uuid4().hex)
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
