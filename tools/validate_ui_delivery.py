"""U7 packaged integration, stopped-profile copy/adoption and integrity gates. No COM."""
from pathlib import Path
from datetime import datetime, timezone
import argparse
import csv
import ctypes
import io
import json
import shutil
import subprocess
import threading
import time
from bundle_manifest import ROOT, sha, verify
from validate_core import rpc, mutate


def wait(check, seconds=25):
    until=time.monotonic()+seconds
    while time.monotonic()<until:
        try:
            value=check()
            if value:return value
        except (OSError,ValueError,KeyError,StopIteration,ConnectionError):pass
        time.sleep(.06)
    raise AssertionError('U7 integration deadline expired')


def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--bundle',type=Path,required=True);args=parser.parse_args()
    bundle=args.bundle.resolve();verified=verify(bundle,True,True)
    qa=ROOT/'target/qa'/('ui-delivery-'+datetime.now().strftime('%Y%m%d-%H%M%S'));qa.mkdir(parents=True)
    profiles=[];owned=[];checks=[];errors=[];acknowledged={};stopping=threading.Event();feeder=None
    kernel=ctypes.WinDLL('kernel32',use_last_error=True);kernel.OpenProcess.argtypes=[ctypes.c_uint32,ctypes.c_int,ctypes.c_uint32];kernel.OpenProcess.restype=ctypes.c_void_p;kernel.WaitForSingleObject.argtypes=[ctypes.c_void_p,ctypes.c_uint32];kernel.CloseHandle.argtypes=[ctypes.c_void_p]
    def plugin(p,id):return next(v for v in rpc(p,'plugins')['plugins'] if v['id']==id)
    def control(p,id,action):return mutate(p,'plugin_control',id=id,action=action)
    def stop(p):
        endpoint=json.loads((p/'endpoint.json').read_text());ids=[endpoint['pid']]
        try:ids += [v['pid'] for v in rpc(p,'plugins')['plugins'] if v['pid']]
        except (OSError,KeyError):pass
        handles=[h for pid in ids if (h:=kernel.OpenProcess(0x100000,False,pid))]
        try:
            assert mutate(p,'stop')['result']=='durable'
            for h in handles:assert kernel.WaitForSingleObject(h,15000)==0
        finally:
            for h in handles:kernel.CloseHandle(h)
    def start(p):
        assert qa in p.resolve().parents
        if p not in profiles:profiles.append(p)
        with (qa/('launch-'+str(len(owned))+'.log')).open('wb') as log:
            result=subprocess.run([str(bundle/'kern-launch.exe'),'--profile',str(p),'--open','0'],cwd=qa,stdout=log,stderr=log,timeout=40)
        assert result.returncode==0
        wait(lambda:plugin(p,'kern.ui-host')['state']=='running')
        owned.append(p)
    def history(p):
        out=[];cursor=0
        while True:
            v=rpc(p,'history',after=cursor);assert v['result']=='history';out+=v['events'];cursor=v['next']
            if cursor==v['through']:return out
    def browser(p,phase):
        result=subprocess.run(['node','tools/validate_ui_delivery_browser.cjs',str(p),str(qa),phase],cwd=ROOT,capture_output=True,timeout=120)
        (qa/('browser-'+phase+'.log')).write_bytes(result.stdout+result.stderr)
        assert result.returncode==0,(result.stdout+result.stderr).decode('utf8',errors='replace')
        return json.loads(result.stdout)
    try:
        p=qa/'profile';start(p);assert rpc(p,'calibration')['revision']==0 and plugin(p,'im2480')['pid'] is None
        # Repackaging a live executable directory must fail before writing anything.
        initial=sha(bundle/'manifest.json')
        refused=subprocess.run(['python','tools/package_prototype.py','--output',str(bundle)],cwd=ROOT,capture_output=True,timeout=20)
        assert refused.returncode!=0 and b'in use or not writable' in refused.stderr
        (qa/'live-package-refusal.log').write_bytes(refused.stdout+refused.stderr)
        assert sha(bundle/'manifest.json')==initial
        settings=rpc(p,'status')['status']['settings'];settings['stale_after_ms']=2500
        assert mutate(p,'set_settings',expected_revision=0,settings=settings)['result']=='settings_saved'
        before=rpc(p,'plugin_configuration',id='im2480')['configuration']['config'];config=dict(before,poll_interval_ms=1500,port='COM229')
        saved_config=mutate(p,'save_plugin_configuration',id='im2480',expected=before,config=config)
        assert saved_config['result']=='plugin_configuration',saved_config
        m=json.loads((ROOT/'plugins/calibration.example.json').read_text(encoding='utf8'))
        for item in m['parameters']:item['source']='test'
        m['parameters'][0]['max']=45
        assert mutate(p,'save_calibration',expected_revision=0,map=m)['result']=='durable'
        wait(lambda:rpc(p,'calibration')['active_revision']==1)
        kinds=['unsigned']*3+['signed','float','float']
        opened=mutate(p,'open_source',id='test',resource='SYNTHETIC:U7',channels=[dict(id=i,name='Raw '+str(i),value_type=t) for i,t in enumerate(kinds)],expected_catalog_revision=rpc(p,'status')['status']['catalog_revision'])
        assert opened['result']=='opened'
        def feed():
            try:
                sequence=0
                while not stopping.is_set():
                    sequence+=1
                    batch=dict(source='test',session=opened['session'],sequence=sequence,measured_unix_ms=int(time.time()*1000),samples=[dict(channel=i,quality='good',value=dict(type=kinds[i],value=v)) for i,v in enumerate([32000,30000,25000,20000,1.5,3.1])])
                    r=mutate(p,'ingest',batch=batch);assert r['result']=='durable';acknowledged[r['event_sequence']]=batch;stopping.wait(.1)
            except Exception as e:errors.append(str(e))
        feeder=threading.Thread(target=feed);feeder.start();wait(lambda:len(rpc(p,'snapshot')['parameters'])==6)
        first=browser(p,'prepare');checks.append('Fresh packaged launch from another cwd, hardware off, real UI settings and actual read-only write refusal')
        assert plugin(p,'csv')['pid'] # Saved false policy has not stopped this session.
        for id in ['charts','processor','backup']:
            assert control(p,id,'stop')['result']=='accepted';wait(lambda:plugin(p,id)['state']=='stopped')
            before_raw=rpc(p,'status')['status']['raw_batches'];time.sleep(1.3)
            assert plugin(p,id)['state']=='stopped' and rpc(p,'status')['status']['raw_batches']>before_raw
            if id=='processor':assert rpc(p,'status')['status']['processor_position']<rpc(p,'status')['status']['last_raw_event']
            assert control(p,id,'start')['result']=='accepted';wait(lambda:plugin(p,id)['state']=='running')
        stopping.set();feeder.join(timeout=12);assert not errors,errors
        wait(lambda:(s:=rpc(p,'status')['status'])['processor_position']==s['last_raw_event'])
        wait(lambda:json.loads((p/'backup-status.json').read_text())['position']>=rpc(p,'status')['status']['event_sequence'])
        events=history(p);by_id={v['sequence']:v['data'] for v in events}
        for id,batch in acknowledged.items():assert by_id[id]['event']=='batch_stored' and by_id[id]['batch']==batch
        assert len({v['data']['batch']['raw_event'] for v in events if v['data']['event']=='parameters_stored'})==len(acknowledged)
        checks.append('Explicit charts/processor/backup stop never respawns; raw continues, processor backlog catches up and every acknowledged batch remains exact')
        old_endpoint=json.loads((p/'ui-endpoint.json').read_text())['url'];stop(p);start(p)
        assert plugin(p,'csv')['pid'] is None and plugin(p,'im2480')['pid'] is None
        assert rpc(p,'calibration')['map']==m and rpc(p,'status')['status']['settings']['stale_after_ms']==2500
        assert rpc(p,'plugin_configuration',id='im2480')['configuration']['config']==config
        assert json.loads((p/'ui-endpoint.json').read_text())['url']!=old_endpoint
        second=browser(p,'verify');stop(p)
        rows=list(csv.DictReader(io.StringIO('\n'.join(line for line in (p/'exports/parameters.csv').read_text(encoding='utf8').splitlines() if not line.startswith('#commit,')))))
        assert rows and len({(r['event'],r['parameter']) for r in rows})==len(rows)
        checks.append('Full packaged restart retains native/IM/calibration/UI/backup/startup state, changes browser endpoint, obeys CSV policy and preserves unique CSV records')

        # The previous installed KERN executable is used ONLY with an empty QA
        # profile in headless mode. No working history/COM is opened or copied.
        legacy_exe=ROOT/'dist/Kern-Prototype-0.1.0/kern-core.exe';assert legacy_exe.is_file()
        old=qa/'legacy-original';profiles.append(old)
        with (qa/'legacy.log').open('wb') as log:
            child=subprocess.Popen([str(legacy_exe),'serve','--storage','redb','--profile',str(old)],stdout=log,stderr=log,creationflags=0x08000000)
        try:
            wait(lambda:rpc(old,'status')['result']=='status')
            src=mutate(old,'open_source',id='legacy',resource='SYNTHETIC:LEGACY',channels=[dict(id=0,name='Raw',value_type='unsigned')],expected_catalog_revision=0)
            for seq in range(1,11):assert mutate(old,'ingest',batch=dict(source='legacy',session=src['session'],sequence=seq,measured_unix_ms=int(time.time()*1000),samples=[dict(channel=0,quality='good',value=dict(type='unsigned',value=seq))]))['result']=='durable'
            old_events=history(old);stop(old);child.wait(timeout=15)
        finally:
            if child.poll() is None:child.kill();child.wait(timeout=5)
        original_hashes={f.relative_to(old).as_posix():sha(f) for f in old.rglob('*') if f.is_file()}
        migrated=qa/'legacy-copy';shutil.copytree(old,migrated)
        assert {f.relative_to(migrated).as_posix():sha(f) for f in migrated.rglob('*') if f.is_file()}==original_hashes
        # Explicit pre-start hardware-off policy for this isolated migration.
        (migrated/'startup-policy.json').write_text(json.dumps(dict(schema=1,revision=0,origin='legacy',plugins={id:id!='im2480' for id in ['im2480','processor','charts','backup','csv']})),encoding='utf8')
        start(migrated);assert plugin(migrated,'im2480')['pid'] is None
        assert rpc(migrated,'startup_policy')['policy']['origin']=='legacy'
        new_events=history(migrated);assert [v for v in new_events if v['data']['event']=='batch_stored']==[v for v in old_events if v['data']['event']=='batch_stored']
        assert (migrated/'history-manifest.json').is_file();stop(migrated)
        assert {f.relative_to(old).as_posix():sha(f) for f in old.rglob('*') if f.is_file()}==original_hashes
        checks.append('Previous installed core creates a synthetic legacy ledger headlessly; stopped full copy is byte-verified, new core adopts only copy and leaves original unchanged')
        report=dict(schema=1,stage='U7',passed=True,date=datetime.now(timezone.utc).isoformat(),checks=checks,browser=[first,second],acknowledged_batches=len(acknowledged),csv_rows=len(rows),bundle=verified,legacy_core_sha256=sha(legacy_exe),hardware_ports_used=False,working_profile_modified=False,not_checked=['Active-profile migration/copy','Actual COM','Weak hardware/GPU/endurance/macOS/power loss','Automatic coordinated live copy/drain'])
        (qa/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8');print(json.dumps(dict(passed=True,report=str(qa/'report.json'))))
    finally:
        stopping.set()
        if feeder:feeder.join(timeout=12)
        for p in reversed(profiles):
            assert qa in p.resolve().parents
            try:stop(p)
            except (OSError,ValueError,ConnectionError,AssertionError):pass


if __name__=='__main__':main()
