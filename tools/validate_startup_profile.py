"""U5 acceptance: owned QA profiles, real supervisor/host, synthetic IM2480 process. No COM."""
from datetime import datetime,timezone,timedelta
import copy,hashlib,json,os,shutil,subprocess,time
from pathlib import Path
from validate_core import rpc,mutate

ROOT=Path(__file__).resolve().parents[1]
QA=ROOT/'target/qa'/('startup-profile-'+datetime.now().strftime('%Y%m%d-%H%M%S'))
REL=ROOT/'target/release'

def wait(fn,seconds=25):
    end=time.monotonic()+seconds
    while time.monotonic()<end:
        try:
            result=fn()
            if result:return result
        except (OSError,ValueError,KeyError,StopIteration,ConnectionError):pass
        time.sleep(.08)
    raise AssertionError('U5 fixture did not progress')

def main():
    QA.mkdir(parents=True)
    children=[];logs=[];checks=[];owned_profiles=[]
    def spawn(exe,*args,cwd=None,env=None):
        log=(QA/(str(len(logs))+'-process.log')).open('wb');logs.append(log)
        child=subprocess.Popen([str(exe),*map(str,args)],cwd=cwd or ROOT,env=env,stdin=subprocess.PIPE,stdout=log,stderr=log,creationflags=0x08000000)
        children.append(child);return child
    def start(profile,packages):
        if profile not in owned_profiles:owned_profiles.append(profile)
        child=spawn(REL/'kern-core.exe','run','--storage','redb','--profile',profile,'--plugins',packages,cwd=QA)
        wait(lambda:rpc(profile,'plugins').get('result')=='plugins')
        return child
    def stop(profile,child):
        reply=mutate(profile,'stop');assert reply['result']=='durable',reply;child.wait(timeout=12)
    def policy(profile):return rpc(profile,'startup_policy')['policy']
    def plugin(profile,id):return next(p for p in rpc(profile,'plugins')['plugins'] if p['id']==id)
    def control(profile,id,action):return mutate(profile,'plugin_control',id=id,action=action)
    def config(profile):
        reply=rpc(profile,'plugin_configuration',id='im2480');assert reply['result']=='plugin_configuration',reply;return reply['configuration']
    def save_config(profile,before,after):
        reply=mutate(profile,'save_plugin_configuration',id='im2480',expected=before,config=after);assert reply['result']=='plugin_configuration',reply;return reply['configuration']
    def save_policy(profile,values):
        p=policy(profile);p['plugins'].update(values);reply=mutate(profile,'save_startup_policy',expected_revision=p['revision'],plugins=p['plugins']);assert reply['result']=='startup_policy',reply;return reply['policy']
    def raw(profile,id):
        opened=mutate(profile,'open_source',id=id,resource='SYNTHETIC:U5:'+id,channels=[dict(id=0,name='Synthetic value',value_type='unsigned')],expected_catalog_revision=rpc(profile,'status')['status']['catalog_revision'])
        assert opened['result']=='opened',opened
        assert mutate(profile,'ingest',batch=dict(source=id,session=opened['session'],sequence=1,measured_unix_ms=int(time.time()*1000),samples=[dict(channel=0,quality='good',value=dict(type='unsigned',value=42))]))['result']=='durable'
    try:
        probe=QA/'probe.exe';subprocess.run(['rustc','--edition=2024','-O',str(ROOT/'tools/fixtures/startup_probe.rs'),'-o',str(probe)],check=True,capture_output=True)
        bundle=QA/'bundle'
        subprocess.run(['python','tools/package_prototype.py','--output',str(bundle)],cwd=ROOT,check=True,capture_output=True,timeout=90)
        assert not (bundle/'plugins/im2480/config.json').exists()
        assert 'plugins/im2480/config.json' not in json.loads((bundle/'manifest.json').read_text())['files']
        retained=bundle/'plugins/im2480/config.json';retained.write_bytes(b'QA legacy bytes preserved during packaging')
        subprocess.run(['python','tools/package_prototype.py','--output',str(bundle)],cwd=ROOT,check=True,capture_output=True,timeout=90)
        assert retained.read_bytes()==b'QA legacy bytes preserved during packaging'
        assert 'plugins/im2480/config.json' not in json.loads((bundle/'manifest.json').read_text())['files']
        retained.unlink() # Only this validator's own synthetic input, before any process starts.
        # IM is never the real hardware executable in this validator.
        shutil.copyfile(probe,bundle/'plugins/im2480/im2480.exe')
        packages=bundle/'plugins'
        worker=packages/'worker';worker.mkdir();shutil.copyfile(probe,worker/'probe.exe')
        worker_manifest=dict(schema=1,id='test.worker',name='Synthetic worker',version='1',protocol=1,executable='probe.exe',args=['--tag','worker'])
        (worker/'plugin.json').write_text(json.dumps(worker_manifest))
        profile=QA/'profile-a';child=start(profile,packages)
        p=policy(profile);assert p['origin']=='new' and p['plugins']['im2480'] is False
        wait(lambda:plugin(profile,'charts')['state']=='running' and plugin(profile,'processor')['pid'] and plugin(profile,'kern.ui-host')['pid'])
        assert plugin(profile,'im2480')['pid'] is None and plugin(profile,'test.worker')['pid'] is None
        assert rpc(profile,'calibration')['revision']==0
        raw(profile,'u5-first')
        checks.append('New desktop profile starts software only, preserves calibration revision zero and keeps IM2480/generic plugins stopped')

        base=config(profile)['config'];assert base['port']==''
        desired=copy.deepcopy(base);desired['port']='COM211';save_config(profile,base,desired)
        target=profile/'plugins/im2480/config.json';assert json.loads(target.read_text())==desired
        assert plugin(profile,'im2480')['pid'] is None and not (profile/'probe.log').exists()
        second=QA/'profile-b';b=start(second,packages);before=config(second)['config'];other=copy.deepcopy(before);other['port']='COM212';save_config(second,before,other)
        assert config(profile)['config']['port']=='COM211' and config(second)['config']['port']=='COM212'
        stop(second,b)
        checks.append('Stopped IM2480 settings persist in two independent profile files; saving never launches the synthetic source or a COM port')

        # Real UI and form adapter, not a fake startup-policy API.
        browser=subprocess.run(['node','tools/validate_startup_profile_browser.cjs',str(profile),str(QA)],cwd=ROOT,capture_output=True,timeout=150)
        (QA/'browser-console.log').write_bytes(browser.stdout+browser.stderr);assert browser.returncode==0,(browser.stdout+browser.stderr).decode('utf8',errors='replace')
        browser_report=json.loads(browser.stdout)
        desired=config(profile)['config'];assert desired['poll_interval_ms']==1250
        assert rpc(profile,'calibration')['revision']==0
        raw(profile,'u5-after-ui');assert rpc(profile,'status')['status']['raw_batches']>=2
        checks.append('Real browser saves/reloads guarded startup forms and stopped IM2480 settings without creating a calibration revision')

        save_policy(profile,{'test.worker':True,'charts':True,'im2480':False})
        assert plugin(profile,'test.worker')['pid'] is None
        assert control(profile,'test.worker','start')['result']=='accepted';first=wait(lambda:plugin(profile,'test.worker')['pid'])
        assert control(profile,'test.worker','stop')['result']=='accepted';wait(lambda:plugin(profile,'test.worker')['pid'] is None)
        revision=policy(profile)['revision'];control(profile,'','rescan');time.sleep(1.2)
        assert plugin(profile,'test.worker')['pid'] is None and policy(profile)['revision']==revision and policy(profile)['plugins']['test.worker']
        # Reopen the running core through a launcher outside its working directory.
        existing_pid=rpc(profile,'status')['status']['boot']
        launch=subprocess.run([str(bundle/'kern-launch.exe'),'--profile',str(profile),'--open','0'],cwd=QA,capture_output=True,timeout=25)
        assert launch.returncode==0,(launch.stdout,launch.stderr)
        assert plugin(profile,'test.worker')['pid'] is None and rpc(profile,'status')['status']['boot']==existing_pid
        stop(profile,child);child=start(profile,packages);wait(lambda:plugin(profile,'test.worker')['pid'])
        assert policy(profile)['revision']==revision and config(profile)['config']==desired
        checks.append('Saving autostart does not change a running session; explicit stop survives rescan/launcher reopening, while a full core restart reapplies saved policy')

        # Bounded crash recovery on an owned synthetic plugin, without hardware.
        control(profile,'test.worker','stop');wait(lambda:plugin(profile,'test.worker')['pid'] is None)
        worker_manifest['args']=['--tag','worker','--exit-after-ms','80'];(worker/'plugin.json').write_text(json.dumps(worker_manifest));control(profile,'','rescan');time.sleep(.4)
        control(profile,'test.worker','start');wait(lambda:'Safe mode' in plugin(profile,'test.worker')['detail'],15)
        assert plugin(profile,'test.worker')['pid'] is None and policy(profile)['plugins']['test.worker']
        checks.append('Crashing synthetic plugin is limited to three launches in 60 seconds; safe mode does not overwrite desired autostart')

        # The old portable package copy becomes archival after the marker, and
        # cannot override later profile edits even across a full restart.
        legacy_root=QA/'legacy-plugins';shutil.copytree(packages,legacy_root)
        legacy_config=copy.deepcopy(desired);legacy_config['port']='COM213'
        legacy_file=legacy_root/'im2480/config.json';legacy_file.write_text(json.dumps(legacy_config))
        manifest=json.loads((legacy_root/'im2480/plugin.json').read_text());manifest['args']=['run','--config','config.json'];(legacy_root/'im2480/plugin.json').write_text(json.dumps(manifest))
        old=QA/'legacy-profile';owned_profiles.append(old);head=spawn(REL/'kern-core.exe','serve','--storage','redb','--profile',old);wait(lambda:rpc(old,'status')['result']=='status');stop(old,head)
        # Simulate a pre-U5 profile, not an interrupted U5 bootstrap.
        for name in ['startup-policy.json','profile-schema.json']:(old/name).unlink()
        c=start(old,legacy_root);wait(lambda:plugin(old,'im2480')['pid']);assert policy(old)['origin']=='legacy' and policy(old)['plugins']['im2480']
        wait(lambda:(old/'plugins/im2480/migration.json').exists());assert json.loads(legacy_file.read_text())==legacy_config
        control(old,'im2480','stop');wait(lambda:plugin(old,'im2480')['pid'] is None)
        new=copy.deepcopy(config(old)['config']);new['port']='COM214';save_config(old,legacy_config,new)
        stop(old,c);c=start(old,legacy_root);wait(lambda:plugin(old,'im2480')['pid']);assert config(old)['config']==new and json.loads(legacy_file.read_text())==legacy_config
        stop(old,c)
        checks.append('Pre-U5 history imports prior startup once; legacy manifest config migrates before a synthetic source starts, remains archival after edits/restart and is never overwritten')
        manifest['args']=['run'];(legacy_root/'im2480/plugin.json').write_text(json.dumps(manifest))
        upgraded=QA/'updated-manifest-profile';up=start(upgraded,legacy_root)
        preview=config(upgraded);assert preview['origin']=='legacy' and preview['config']==legacy_config
        save_config(upgraded,legacy_config,new);assert config(upgraded)['config']==new and json.loads(legacy_file.read_text())==legacy_config
        assert plugin(upgraded,'im2480')['pid'] is None;stop(upgraded,up)
        checks.append('Updated manifest without --config still finds the retained legacy config; repackaging preserves its bytes and excludes it from shipped resources')

        # Corrupt/unknown profile documents remain byte-identical. Raw/core
        # remains available; optional auto-start is refused.
        stop(profile,child)
        startup=profile/'startup-policy.json';startup.unlink()
        child=start(profile,packages);time.sleep(.5);assert not startup.exists();assert all(p['pid'] is None for p in rpc(profile,'plugins')['plugins'] if not p['required'])
        raw(profile,'u5-missing-policy');stop(profile,child)
        corrupt=b'{"schema":99}';startup.write_bytes(corrupt)
        child=start(profile,packages);time.sleep(.7);assert all(p['pid'] is None for p in rpc(profile,'plugins')['plugins'] if not p['required'])
        assert rpc(profile,'startup_policy')['result']=='error' and startup.read_bytes()==corrupt
        assert rpc(profile,'status')['result']=='status';raw(profile,'u5-failed-policy');stop(profile,child)
        checks.append('Missing initialized policy is not recreated; unknown startup schema is preserved, optional startup fails closed and core still durably accepts raw')

        # New launcher default is stable across cwd, isolated from real user data.
        appdata=QA/'appdata';env=os.environ.copy();env['LOCALAPPDATA']=str(appdata)
        default=appdata/'Kern/profiles/default';owned_profiles.append(default)
        # Windows detached descendants can retain inherited capture-pipe handles;
        # wait for the launcher process itself with file-backed diagnostic output.
        launch_log=QA/'default-launch.log'
        with launch_log.open('wb') as log:
            result=subprocess.run([str(bundle/'kern-launch.exe'),'--open','0'],cwd=QA,env=env,stdout=log,stderr=log,timeout=35)
        assert result.returncode==0,launch_log.read_text(encoding='utf8',errors='replace')
        wait(lambda:rpc(default,'status')['result']=='status');assert not policy(default)['plugins']['im2480']
        assert not (bundle/'data/prototype').exists();assert rpc(default,'calibration')['revision']==0
        # Detached core is still owned by this fixture's explicit profile.
        mutate(default,'stop');wait(lambda:not (default/'endpoint.json').exists())
        checks.append('Packaged launcher chooses an isolated LOCALAPPDATA profile from another cwd and never creates a portable profile or test calibration')

        scope=[p for folder in ['crates/core','crates/protocol','crates/plugins','crates/launch','crates/im2480','crates/charts','crates/ui-host'] for p in (ROOT/folder).rglob('*') if p.suffix in ('.rs','.js','.css','.html','.toml')]
        scope += [ROOT/'Cargo.lock',ROOT/'plugins/im2480/plugin.json',ROOT/'tools/package_prototype.py']
        digest=hashlib.sha256()
        for f in sorted(scope):digest.update(f.relative_to(ROOT).as_posix().encode()+b'\0');digest.update(f.read_bytes().replace(b'\r\n',b'\n'))
        report=dict(schema=1,passed=True,date=datetime.now(timezone(timedelta(hours=4))).isoformat(timespec='seconds'),stage='U5',checks=checks,browser=browser_report,hardware_ports_used=False,im2480_process='Compiled synthetic probe; no device APIs',source_scope=[p.relative_to(ROOT).as_posix() for p in sorted(scope)],source_sha256=digest.hexdigest(),binaries={n:hashlib.sha256((REL/(n+'.exe')).read_bytes()).hexdigest() for n in ['kern-core','kern-shell','kern-launch','kern-ui-host','kern-charts','im2480','kern-processor','kern-recorder']},not_checked=['Working profile/dist deployment','Actual COM/hardware','Power-loss durability','Weak hardware/endurance/macOS'])
        (QA/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
        print(json.dumps(dict(passed=True,report=str(QA/'report.json'))))
    finally:
        for profile in reversed(owned_profiles):
            assert QA in profile.parents
            try:mutate(profile,'stop')
            except (OSError,ValueError,ConnectionError):pass
        for child in reversed(children):
            if child.poll() is None:
                try:child.stdin.write(b'stop\n');child.stdin.flush();child.wait(timeout=8)
                except (OSError,subprocess.TimeoutExpired):child.kill();child.wait(timeout=5)
        for log in logs:log.close()

if __name__=='__main__':main()
