"""Package executables/resources/defaults; never overwrite mutable profile configuration."""
from __future__ import annotations
import argparse,hashlib,json,shutil,subprocess
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]

def copy_file(source,target):
    source,target=Path(source),Path(target)
    if target.is_file() and hashlib.sha256(source.read_bytes()).digest()==hashlib.sha256(target.read_bytes()).digest():
        return
    shutil.copyfile(source,target)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--config',type=Path)
    parser.add_argument('--output',type=Path,default=ROOT/'dist/Kern-Prototype-0.1.0')
    args=parser.parse_args()
    bundle=args.output.resolve()
    bundle.mkdir(parents=True,exist_ok=True)
    metadata=json.loads(subprocess.check_output(['cargo','metadata','--locked','--format-version','1'],cwd=ROOT))
    inventory=[]
    for package in metadata['packages']:
        if package['source'] is None:continue
        source=Path(package['manifest_path']).parent
        folder=ROOT/'third_party/licenses'/f"{package['name']}-{package['version']}"
        notices=[]
        for path in sorted(source.iterdir()):
            if path.is_file() and path.name.upper().startswith(('LICENSE','COPYING','NOTICE','AUTHORS')):
                folder.mkdir(parents=True,exist_ok=True)
                target=folder/path.name;target.write_bytes(path.read_bytes().rstrip(b'\r\n')+b'\n');notices.append(target.relative_to(ROOT).as_posix())
        if package['name']=='zstd-sys':
            upstream=source/'zstd/LICENSE'
            target=folder/'LICENSE-ZSTD';target.write_bytes(upstream.read_bytes().rstrip(b'\r\n')+b'\n');notices.append(target.relative_to(ROOT).as_posix())
        if not notices:raise RuntimeError('Missing dependency notices: '+package['name'])
        inventory.append(dict(name=package['name'],version=package['version'],license=package['license'],selected='MIT + Unicode-3.0' if package['name']=='unicode-ident' else ('BSD-3-Clause' if package['name'] in ('zstd-safe','zstd-sys') else 'MIT'),source=f"https://crates.io/crates/{package['name']}/{package['version']}",notices=notices))
    (ROOT/'docs/dependencies.json').write_text(json.dumps(inventory,indent=2)+'\n',encoding='utf8')
    uplot=ROOT/'third_party/uplot-1.6.32'
    pinned=json.loads((uplot/'source.json').read_text())
    for name,digest in pinned['files'].items():assert hashlib.sha256((uplot/name).read_bytes()).hexdigest()==digest,name
    for name in ('kern-core.exe','kern-shell.exe','kern-ui-host.exe','kern-launch.exe'):
        copy_file(ROOT/'target/release'/name,bundle/name)
    for name,exe in [('im2480','im2480.exe'),('processor','kern-processor.exe'),('charts',None),('csv','kern-recorder.exe'),('backup','kern-recorder.exe')]:
        folder=bundle/'plugins'/name;folder.mkdir(parents=True,exist_ok=True)
        copy_file(ROOT/'plugins'/name/'plugin.json',folder/'plugin.json')
        if exe:copy_file(ROOT/'target/release'/exe,folder/exe)
    if args.config:
        subprocess.run([str(ROOT/'target/release/im2480.exe'),'check','--config',str(args.config.resolve())],check=True,capture_output=True)
    copy_file(args.config if args.config else ROOT/'plugins/im2480/config.example.json',bundle/'plugins/im2480/config.example.json')
    # An old portable install may still contain config.json. Keep its bytes for
    # migration; never overwrite it or include it as a shipped package resource.
    copy_file(ROOT/'plugins/calibration.example.json',bundle/'calibration.example.json')
    shutil.copytree(ROOT/'third_party/licenses',bundle/'third_party/licenses',dirs_exist_ok=True)
    dest=bundle/'third_party/uplot-1.6.32';dest.mkdir(parents=True,exist_ok=True)
    for name in ('LICENSE','source.json'):copy_file(uplot/name,dest/name)
    for rel in ['LICENSE',*[p.relative_to(ROOT).as_posix() for p in (ROOT/'docs').rglob('*') if p.is_file() and p.suffix in ('.md','.json')]]:
        source=ROOT/rel
        if source.exists():
            dest=bundle/rel;dest.parent.mkdir(parents=True,exist_ok=True);copy_file(source,dest)
    for name,command in {
        'Start-Kern.cmd':'kern-launch.exe',
        'Stop-Kern.cmd':'kern-launch.exe --action stop',
        'Status.cmd':'kern-launch.exe --action status',
        'Check-Data.cmd':'kern-launch.exe --action check',
    }.items():
        (bundle/name).write_text('@echo off\ncd /d "%~dp0"\n'+command+'\nif errorlevel 1 pause\n',encoding='ascii')
    (bundle/'README.txt').write_text('KERN — первый сквозной прототип, не промышленная версия.\n\nStart-Kern.cmd — запуск ядра, IM2480, интерпретатора, графиков, CSV и резерва.\nОкно графиков использует установленный Edge/Chrome в режиме приложения. Интернет не нужен.\nКарты по умолчанию ТЕСТОВЫЕ; изменяйте их на вкладке Калибровки.\nCOM задаётся в plugins/im2480/config.json. Старые профили не используются.\n\nЗакрытие окна не останавливает запись. Stop-Kern.cmd — полная остановка.\nОсновная история: data/prototype/measurements.redb + history-manifest.json + history/*.redb. Переносить весь профиль целиком.\nCSV: data/prototype/exports/parameters.csv (служебные строки #commit пропускать).\nРезерв: состав, папка и сжатие — в настройках «Восстановительный резерв». Новые профили: data/prototype/backup/hourly-v2/YYYY-MM-DD/*.kbk. Для активного файла сохраняйте также соседний .tail. Старый журнал v1 остаётся отдельно.\nПроверка Check-Data.cmd выполняется при остановленном ядре.\nПодробности: docs/PROTOTYPE.md. Сеть, реальные датчики, слабые ПК и power-loss ещё не приняты.\n',encoding='utf8')
    readme=(bundle/'README.txt').read_text(encoding='utf8').replace('COM задаётся в plugins/im2480/config.json. Старые профили не используются.','Новый профиль: %LOCALAPPDATA%/Kern/profiles/default; --profile задаёт другой. Прежний data/prototype с историей остаётся на месте.\nIM2480 в новом профиле выключен. Порт задаётся на вкладке Модули при остановленном приёме; сохраняется в profile/plugins/im2480/config.json.\nАвтозапуск задаётся через ⋮ → Автозапуск; остановка сейчас не меняет эту настройку. Старый пакетный config.json сохраняется как источник миграции.').replace('Start-Kern.cmd — запуск ядра, IM2480, интерпретатора, графиков, CSV и резерва.','Start-Kern.cmd — запуск ядра и плагинов по сохранённой политике профиля.').replace('Карты по умолчанию ТЕСТОВЫЕ; изменяйте их на вкладке Калибровки.','Открытие программы не создаёт карту калибровок. Выберите набор параметров и задайте калибровки перед приёмом.').replace('Основная история: data/prototype/','Основная история: profile/').replace('CSV: data/prototype/','CSV: profile/').replace('Новые профили: data/prototype/','Новые профили: profile/')
    readme+='\nОбязательный kern-ui-host обслуживает все вкладки. Графики включаются отдельно без собственного процесса.\nЗакрытие браузера не останавливает host или запись. При сбое ядро перезапускает только host; после трёх запусков за минуту повтор доступен из нативной оболочки.\n'
    (bundle/'README.txt').write_text(readme,encoding='utf8')
    files={p.relative_to(bundle).as_posix():dict(bytes=p.stat().st_size,sha256=hashlib.sha256(p.read_bytes()).hexdigest()) for p in bundle.rglob('*') if p.is_file() and 'data' not in p.relative_to(bundle).parts and p.name!='manifest.json' and p.relative_to(bundle).as_posix() not in ('plugins/im2480/config.json','plugins/charts/kern-charts.exe')}
    (bundle/'manifest.json').write_text(json.dumps(dict(version='0.1.0',files=files),indent=2)+'\n',encoding='utf8')
    print(json.dumps(dict(bundle=str(bundle),files=len(files))))

if __name__=='__main__':main()
