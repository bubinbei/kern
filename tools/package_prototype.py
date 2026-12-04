"""Package executables/resources/defaults; never overwrite mutable profile configuration."""
from __future__ import annotations
import argparse,hashlib,json,shutil,subprocess
from pathlib import Path
from bundle_manifest import preflight, manifest, verify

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
    preflight(bundle)
    bundle.mkdir(parents=True,exist_ok=True)
    resources=set()
    def ship(source,target):
        copy_file(source,target)
        resources.add(Path(target).relative_to(bundle).as_posix())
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
        ship(ROOT/'target/release'/name,bundle/name)
    for name,exe in [('im2480','im2480.exe'),('processor','kern-processor.exe'),('charts',None),('log-charts',None),('csv','kern-recorder.exe'),('backup','kern-recorder.exe')]:
        folder=bundle/'plugins'/name;folder.mkdir(parents=True,exist_ok=True)
        ship(ROOT/'plugins'/name/'plugin.json',folder/'plugin.json')
        if exe:ship(ROOT/'target/release'/exe,folder/exe)
    if args.config:
        subprocess.run([str(ROOT/'target/release/im2480.exe'),'check','--config',str(args.config.resolve())],check=True,capture_output=True)
    ship(args.config if args.config else ROOT/'plugins/im2480/config.example.json',bundle/'plugins/im2480/config.example.json')
    # An old portable install may still contain config.json. Keep its bytes for
    # migration; never overwrite it or include it as a shipped package resource.
    ship(ROOT/'plugins/calibration.example.json',bundle/'calibration.example.json')
    for source in (ROOT/'third_party/licenses').rglob('*'):
        if source.is_file():
            target=bundle/source.relative_to(ROOT);target.parent.mkdir(parents=True,exist_ok=True);ship(source,target)
    dest=bundle/'third_party/uplot-1.6.32';dest.mkdir(parents=True,exist_ok=True)
    for name in ('LICENSE','source.json'):ship(uplot/name,dest/name)
    for rel in ['LICENSE',*[p.relative_to(ROOT).as_posix() for p in (ROOT/'docs').rglob('*') if p.is_file() and p.suffix in ('.md','.json')]]:
        source=ROOT/rel
        if source.exists():
            dest=bundle/rel;dest.parent.mkdir(parents=True,exist_ok=True);ship(source,dest)
    for name,command in {
        'Start-Kern.cmd':'kern-launch.exe',
        'Stop-Kern.cmd':'kern-launch.exe --action stop',
        'Status.cmd':'kern-launch.exe --action status',
        'Check-Data.cmd':'kern-launch.exe --action check',
        'Start-Kern-Isolated.cmd':'kern-launch.exe --profile data/isolated',
        'Stop-Kern-Isolated.cmd':'kern-launch.exe --profile data/isolated --action stop',
        'Status-Isolated.cmd':'kern-launch.exe --profile data/isolated --action status',
        'Check-Isolated.cmd':'kern-launch.exe --profile data/isolated --action check',
    }.items():
        command=command.replace('kern-launch.exe','".\\kern-launch.exe"',1)
        (bundle/name).write_text('@echo off\ncd /d "%~dp0"\n'+command+'\nif errorlevel 1 pause\n',encoding='ascii')
        resources.add(name)
    (bundle/'README.txt').write_text('KERN — первый сквозной прототип, не промышленная версия.\n\nStart-Kern.cmd — запуск ядра, IM2480, интерпретатора, графиков, CSV и резерва.\nОкно графиков использует установленный Edge/Chrome в режиме приложения. Интернет не нужен.\nКарты по умолчанию ТЕСТОВЫЕ; изменяйте их на вкладке Калибровки.\nCOM задаётся в plugins/im2480/config.json. Старые профили не используются.\n\nЗакрытие окна не останавливает запись. Stop-Kern.cmd — полная остановка.\nОсновная история: data/prototype/measurements.redb + history-manifest.json + history/*.redb. Переносить весь профиль целиком.\nCSV: data/prototype/exports/parameters.csv (служебные строки #commit пропускать).\nРезерв: состав, папка и сжатие — в настройках «Восстановительный резерв». Новые профили: data/prototype/backup/hourly-v2/YYYY-MM-DD/*.kbk. Для активного файла сохраняйте также соседний .tail. Старый журнал v1 остаётся отдельно.\nПроверка Check-Data.cmd выполняется при остановленном ядре.\nПодробности: docs/PROTOTYPE.md. Сеть, реальные датчики, слабые ПК и power-loss ещё не приняты.\n',encoding='utf8')
    readme=(bundle/'README.txt').read_text(encoding='utf8').replace('COM задаётся в plugins/im2480/config.json. Старые профили не используются.','Новый профиль: %LOCALAPPDATA%/Kern/profiles/default; --profile задаёт другой. Прежний data/prototype с историей остаётся на месте.\nIM2480 в новом профиле выключен. Порт задаётся на вкладке Модули при остановленном приёме; сохраняется в profile/plugins/im2480/config.json.\nАвтозапуск задаётся через ⋮ → Автозапуск; остановка сейчас не меняет эту настройку. Старый пакетный config.json сохраняется как источник миграции.').replace('Start-Kern.cmd — запуск ядра, IM2480, интерпретатора, графиков, CSV и резерва.','Start-Kern.cmd — запуск ядра и плагинов по сохранённой политике профиля.').replace('Карты по умолчанию ТЕСТОВЫЕ; изменяйте их на вкладке Калибровки.','Открытие программы не создаёт карту калибровок. Выберите набор параметров и задайте калибровки перед приёмом.').replace('Основная история: data/prototype/','Основная история: profile/').replace('CSV: data/prototype/','CSV: profile/').replace('Новые профили: data/prototype/','Новые профили: profile/')
    readme+='\nОбязательный kern-ui-host обслуживает все вкладки. Графики включаются отдельно без собственного процесса.\nЗакрытие браузера не останавливает host или запись. При сбое ядро перезапускает только host; после трёх запусков за минуту повтор доступен из нативной оболочки.\n'
    readme+='\nU7: для первого знакомства откройте Start-Kern-Isolated.cmd — отдельный профиль data/isolated, IM2480 выключен.\nСтарую работающую установку этот комплект не заменяет. Перед переносом профиля остановите ядро и его писатели, закройте окно; сохраните полный профиль и отдельно настроенные внешние каталоги резерва. Переносите только копию. Старый exe не должен открывать мигрированную копию. См. docs/DELIVERY.md.\n'
    (bundle/'README.txt').write_text(readme,encoding='utf8')
    resources.add('README.txt')
    (bundle/'manifest.json').write_text(json.dumps(manifest(bundle,resources),indent=2)+'\n',encoding='utf8')
    verify(bundle,check_source=True,check_release=True)
    print(json.dumps(dict(bundle=str(bundle),files=len(resources))))

if __name__=='__main__':main()
