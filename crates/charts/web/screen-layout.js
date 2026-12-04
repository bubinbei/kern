'use strict';
// Reader for text display presets. Only declared rows in curve tracks are active.
function decodeScreenFile(bytes) {
  if (bytes.byteLength > 32768) throw Error('Файл экрана больше 32 КиБ');
  try { return new TextDecoder('utf-8', {fatal:true}).decode(bytes); }
  catch { return new TextDecoder('windows-1251').decode(bytes); }
}

function parseScreenLayout(text) {
  function number(value) {
    const token = String(value ?? '').trim().replace(',', '.');
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(token) || !Number.isFinite(Number(token)))
      throw Error('Некорректное число в описании экрана');
    return Number(token);
  }
  function count(value, limit) {
    const n = number(value);
    if (!Number.isInteger(n) || n < 0 || n > limit) throw Error('Недопустимое количество строк или колонок');
    return n;
  }
  const sections = new Map();
  let section;
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^[;#]/.test(line)) continue;
    const heading = /^\[([^\]]+)\]$/.exec(line);
    if (heading) {
      const name = heading[1].toLowerCase();
      if (sections.has(name)) throw Error('Повтор раздела ' + name);
      section = new Map(); sections.set(name,section);
    } else {
      const eq = line.indexOf('=');
      if (!section || eq < 1) throw Error('Ожидается текстовый файл экрана .scr');
      section.set(line.slice(0,eq).trim().toLowerCase(),line.slice(eq+1).trim());
    }
  }
  const old = sections.has('осн');
  const total = count(sections.get(old ? 'осн' : 'main')?.get(old ? 'число_колонок' : 'colon_count'),32);
  if (!total) throw Error('В файле нет колонок');
  const kinds = old ? ['curves','depth','time',null,null,'notes'] : ['depth','time','curves','gas','notes'];
  const columns = [];
  for (let i=1; i<=total; i++) {
    const d = sections.get((old ? 'колонка' : 'colon')+i);
    if (!d) throw Error('Отсутствует колонка '+i);
    const kind = kinds[number(d.get(old?'тип':'type'))];
    if (!kind) throw Error('Неизвестный тип колонки '+i);
    const width = number(d.get(old?'ширина':'width'));
    if (width < 0) throw Error('Отрицательная ширина колонки');
    const rows = [];
    if (kind==='curves') {
      if (number(d.get(old?'логарифмический_масштаб':'log_mode') || '0') !== 0 ||
          number(d.get(old?'гистограмма':'auto_ranges') || '0') !== 0)
        throw Error('Этот режим шкалы пока не поддерживается');
      const prefix = old?'строка':'row';
      const n = old ? count([...d.keys()].filter(k=>/^строка\d+$/.test(k)).length,64) : count(d.get('row_count'),64);
      for (let j=1; j<=n; j++) {
        const tokens = (d.get(prefix+j)||'').match(/"[^"]*"|[^\s"]+/g)?.map(s=>s.replace(/^"|"$/g,'')) || [];
        if (tokens.length!==(old?12:9)) throw Error('Не удалось прочитать строку '+j+' в колонке '+i);
        const [lo,hi,name,label,unit,key,pen,color] = (old?[0,2,5,6,7,1,4,3]:[0,5,1,2,3,4,6,7]).map(k=>tokens[k]);
        const min=number(lo),max=number(hi),bgr=count(color,0xffffff);
        const rgb=[bgr&255,(bgr>>8)&255,(bgr>>16)&255].map(n=>n.toString(16).padStart(2,'0')).join('');
        rows.push({name,label,unit,key,min,max,pen:Math.max(1,Math.min(4,number(pen))),color:'#'+rgb});
      }
    }
    columns.push({kind,width,rows});
  }
  return columns;
}
