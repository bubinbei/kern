# Короткий рабочий контекст

`python tools/project_context.py start core --brief` выводит текущий STATE и путь к навыку. Обе формы старта проверяют целостность раундов и актуальность RECENT. Полный `start core` добавляет четыре последних раунда и список источников. Для поиска по источникам из context/projects.json использовать `search core "вопрос"`, по старым раундам добавить `--archive`. Без Python открыть obsidian/Projects/core/STATE.md и .agents/skills/kern-work/SKILL.md.

После задачи подготовить локальный JSON: id (ASCII/kebab-case), date (ISO с часовым поясом), summary (1–2 предложения, ≤750 символов), validation (≤350), sources (1–4 существующих Markdown внутри репозитория), next (≤200, необязательно). Команда: `python tools/project_context.py record core --input context/round.local.json`; затем check. STATE≤2500, RECENT≤6500; RECENT не редактировать вручную, полные rounds не сокращать. Повтор ID с другим содержимым запрещён.

При прерывании между записью истории и RECENT выполнить refresh/check. context/.record.lock удалять только убедившись, что нет активного писателя. Полные source-хеши относятся к своей ревизии, не обновлять прошлые раунды. Скрипт использует только стандартную библиотеку Python.
