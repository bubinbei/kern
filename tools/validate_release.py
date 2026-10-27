"""U7 repeatable Windows release gate. Fixed synthetic-only commands; no live COM test."""
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import subprocess
import time
import os
from bundle_manifest import ROOT, source_identity, verify, sha

REGRESSIONS = [
    ('core','core-'),('desktop','desktop-'),('charts_transport','charts-transport-'),
    ('prototype','prototype-'),('hourly_backup','hourly-backup-'),('segmented_history','segmented-history-'),
    ('parameter_settings','parameter-settings-'),('parameter_presets','parameter-presets-'),
    ('backup_settings','backup-settings-'),('ui_health','ui-health-'),('settings_forms','settings-forms-'),
    ('chart_workspace','chart-workspace-'),('ui_registry','ui-registry-'),('file_inventory','file-inventory-'),
    ('startup_profile','startup-profile-'),('ui_host','ui-host-')]
COVERAGE = {
    '1_persistence_restart_profiles_cwd':['ui_delivery','parameter_settings','startup_profile','chart_workspace'],
    '2_conflict_and_late_get':['settings_forms','chart_workspace','startup_profile'],
    '3_failed_write_corrupt_schema_lost_reply':['ui_delivery','core','settings_forms','chart_workspace'],
    '4_dirty_navigation_scopes':['settings_forms','ui_registry'],
    '5_flags_port_browser_storage':['chart_workspace'],
    '6_missing_parameter_binding':['chart_workspace'],
    '7_independent_stop_and_backlog':['ui_delivery','ui_host'],
    '8_native_file_bridge':['file_inventory'],
    '9_backup_paths_sizes_quota':['file_inventory','backup_settings','ui_health'],
    '10_density_hidden_polling_raw_and_gaps':['ui_delivery','ui_registry','parameter_settings','cargo-tests']}


def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--bundle',type=Path,required=True);args=parser.parse_args()
    qa=ROOT/'target/qa'/('release-'+datetime.now().strftime('%Y%m%d-%H%M%S'));qa.mkdir(parents=True)
    source=source_identity();steps=[]
    def run(name,command,prefix=None,timeout=300):
        print('START '+name,flush=True);started=time.time();log=qa/(name+'.log')
        env=os.environ.copy()
        if name=='file_inventory':env['KERN_VALIDATE_EXPLORER']='1'
        with log.open('wb') as stream:result=subprocess.run(command,cwd=ROOT,stdout=stream,stderr=stream,env=env,timeout=timeout)
        assert result.returncode==0,log.read_text(encoding='utf8',errors='replace')[-12000:]
        item=dict(name=name,command=command,seconds=round(time.time()-started,2),log=str(log),passed=True)
        if prefix:
            reports=[p/'report.json' for p in (ROOT/'target/qa').glob(prefix+'*') if (p/'report.json').is_file() and (p/'report.json').stat().st_mtime>=started-1]
            assert reports,('No fresh evidence',name)
            report=max(reports,key=lambda p:p.stat().st_mtime)
            evidence=json.loads(report.read_text(encoding='utf8'));assert evidence.get('passed',True)
            item.update(report=str(report),report_sha256=sha(report),evidence=evidence)
        steps.append(item);print('PASS '+name,flush=True)
    run('fmt',['cargo','fmt','--all','--','--check'])
    run('clippy',['cargo','clippy','--workspace','--all-targets','--locked','--','-D','warnings'])
    run('cargo-tests',['cargo','test','--workspace','--locked'])
    run('python-tests',['python','-m','unittest','discover','-s','tests','-v'])
    run('release-build',['cargo','build','--workspace','--release','--locked'])
    run('package',['python','tools/package_prototype.py','--output',str(args.bundle.resolve())])
    run('ui_delivery',['python','tools/validate_ui_delivery.py','--bundle',str(args.bundle.resolve())],'ui-delivery-')
    for name,prefix in REGRESSIONS:
        run(name,['python','tools/validate_'+name+'.py'],prefix)
    assert source_identity()==source,'Sources changed during release validation'
    bundle=verify(args.bundle,True,True)
    report=dict(schema=1,stage='U7',passed=True,date=datetime.now(timezone.utc).isoformat(),
                source=source,bundle=bundle,coverage=COVERAGE,steps=steps,hardware_ports_used=False,
                working_profile_modified=False,working_installation_replaced=False,
                limitations=['Native Unicode case is missing-path validation; no non-ASCII filename is created',
                'Some UI faults are injected at API boundary; read-only write failure is real on QA file',
                'No live-profile migration/copy; previous binary tested only headlessly on synthetic data',
                'No weak hardware/GPU/Windows10/macOS/endurance/power-loss acceptance',
                'No coordinated drain/live-copy/retention implementation'])
    out=qa/'report.json';out.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    print(json.dumps(dict(passed=True,report=str(out))),flush=True)


if __name__=='__main__':main()
