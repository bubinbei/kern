---
project: core
type: state
status: active
updated: 2026-10-27
---

# KERN — прототип 0.1.0; стабилизация

U0–U6+A01 source/release проверены;dist прежняя. U6:5process/4browser;UI_HOST.md. Далее U7;retention/drain отдельно. Профиль26.10 quota4ГиБ;приём не возобновлён. Историю не удалять/квоту не повышать.

Rust1.96/Win11;IM2480→redb→processor→uPlot/CSV/backup. Ядро единственный писатель,disk ack до публикации. A01:measurements.redb+history-manifest.json+history/*.redb;4ГиБ/сегмент,без удаления. CRC/collection ID/checkpoint≤16МиБ;4096файлов/manifest1МиБ;cache16+2МиБ. Startup snapshot+tail;legacy целиком один раз,check все события. Сквозные ID/history/raw/plot/restore. Перенос:весь профиль;downgradeнет. STORAGE_LIFECYCLE.md;KJN сохранён,R2 впереди.

IM2480: эксклюзивный COM,FC03,0009=0,6типизированных каналов/модуль,слоты0–15; резерв100×10. Missing по модулю,bounded повтор batch;один IM-процесс/профиль. PID-mailbox≤32КиБ,status≤128КиБ;hot config expected/диск/rollback,история64. Карта/линия отдельны;ДОЛ исходный A/B,записи в прибор нет.

Карты linear-v1/graph-v1:≤256ревизий/128параметров/48КиБ;provider sensor/manual/calculation,DAG/единицы/возраст. Каталог81/7наборов,полный59. Шаблоны≤32/60КиБ;без привязок/ручных значений по умолчанию. Активные карты в backup;библиотека вне. Глубины ручные,авто-ДОЛ/операций нет. processing_context из committed results,окна≤8×302/1–300с;restart/replay,reset новой карты/сессии;монотонная свежесть,float_roundtrip.

kern-shell+ui-host обязательны;charts builtin API1 безPID/exe;UI_HOST.md. UI/API/forms в ui-host;schema1/2,внешнийJSнет. Host pulse2с/lease10с,3старта/60с+manualStart;headless raw независим. U1 guards;U2 presentation-v2/annotations-v1,разныеrevision,autosave450мс;unknown/corrupt сохранять,missingID/live,flags≤80/rawстрокой/profile_id. U3 registry/lifecycle;один⋮/25px/14px;трейackraw/коллекция5с. U5 startup-policyv1 expected-rev≠stop;config+marker profile/plugins/im2480,newIMoff,LOCALAPPDATA;missing completedpolicy→error.

Backup hourly-v2:все raw/control,params10с+CRC-рецепты;файл/час или карта с причиной,папка/сутки;State≤16МиБ,блок≤1МиБ/target256КиБ,Zstd1,.tail/footer;v1 читается. Restore baseline+исходныеseq/ArchiveBaseline48КиБ. Не менять на свечи/1с. Надзор3старта/60с,lease15с,progress20с;stop запрещает restart.

Повтор86Rust/13Python; прежние native/process/browser — CORE_VALIDATION. Не приняты COM/Win10/J4125/macOS/GPU/72ч/power-loss/объём. ASCII пути,AGENTS/MATERIALS;live COM/данные не трогать без задачи.
