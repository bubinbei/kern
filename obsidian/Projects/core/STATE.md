---
project: core
type: state
status: active
updated: 2026-10-27
---

# KERN — прототип 0.1.0; стабилизация

U0–U5+A01 source/release проверены;dist прежняя. U5:9process/4browser;PROFILE_STARTUP.md. Далее U6host/U7;retention/drain отдельно. Рабочий профиль26.10 quota4ГиБ;приём не возобновлён. Не удалять данные/не повышать квоту вместо ротации.

Rust1.96/Win11;IM2480→redb→processor→uPlot/CSV/backup. Ядро единственный писатель,disk ack до публикации. A01:measurements.redb+history-manifest.json+history/*.redb;4ГиБ/сегмент,без удаления. CRC/collection ID/checkpoint≤16МиБ;4096файлов/manifest1МиБ;cache16+2МиБ. Startup active snapshot+tail;legacy целиком один раз,check все события. Сквозные ID/history/raw/plot/restore. Переносить полный профиль;старый exe нельзя. STORAGE_LIFECYCLE.md;KJN сохранён,R2 впереди.

IM2480: эксклюзивный COM,FC03,0009=0,6типизированных каналов/модуль,слоты0–15; резерв100×10. Missing по модулю,bounded повтор batch;один IM-процесс/профиль. PID-mailbox≤32КиБ,status≤128КиБ;hot config expected/диск/rollback,история64. Карта/линия отдельны;ДОЛ исходный A/B,записи в прибор нет.

Карты linear-v1/graph-v1:≤256ревизий/128параметров/48КиБ;provider sensor/manual/calculation,DAG/единицы/возраст. Каталог81/7наборов,полный59. Шаблоны≤32/60КиБ;без привязок/ручных значений по умолчанию. Активные карты в backup;библиотека вне. Глубины ручные,авто-ДОЛ/операций нет. processing_context из committed results,окна≤8×302/1–300с;restart/replay,reset новой карты/сессии;монотонная свежесть,float_roundtrip.

kern-shell обязателен;charts loopback/key/uPlot/EdgeChrome. U1 scopes/guards;U2 presentation-v2/annotations-v1,разныеrevision,autosave450мс;unknown/corrupt сохранять,downgradeнет,missingID/live,flags≤80/rawстрокой/profile_id. U3 registry/lifecycle/fault isolation;внешнийJSнет;hostU6. Один⋮/25px/14px;трейackraw/коллекция5с. U5 startup-policy v1 expected-rev≠stop;config+marker profile/plugins/im2480;новыйIMoff,LOCALAPPDATA;missing completed policy→error.

Backup hourly-v2:все raw/control,params10с+CRC-рецепты;файл/час или карта с причиной,папка/сутки;State≤16МиБ,блок≤1МиБ/target256КиБ,Zstd1,.tail/footer;v1 читается. Restore baseline+исходныеseq/ArchiveBaseline48КиБ. Не менять на свечи/1с. Надзор3старта/60с,lease15с,progress20с;stop запрещает restart.

Повтор84Rust/13Python; прежние native/process/browser — CORE_VALIDATION. Не приняты физика,Win10,J4125/macOS/GPU/72ч/power-loss/месячный объём. ASCII пути,AGENTS/MATERIALS;live COM/данные не трогать без задачи.
