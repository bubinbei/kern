// Parser contract fixtures use invented channels and no customer files.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname,'../crates/charts/web/screen-layout.js'),'utf8');
const {parse,decode} = vm.runInNewContext(source+'\n;({parse:parseScreenLayout, decode:decodeScreenFile})',{TextDecoder});
const recent = '[main]\ncolon_count=2\n[colon1]\ntype=1\nwidth=0,1\n[colon2]\ntype=2\nwidth=0,9\nrow_count=1\nrow1=9 "Test" "T" "V" "signal" -1,5 2 255 0\nrow2=inactive';
const old = '[осн]\nчисло_колонок=2\n[колонка1]\nтип=2\nширина=10\n[колонка2]\nтип=0\nширина=90\nстрока1=9 "signal" -1,5 255 2 "Test" "T" "V" 5 0 0 0';
for(const input of [recent,old]){
  const [time,track]=parse(input);
  assert.equal(time.kind,'time');assert.equal(track.rows.length,1);
  assert.equal(track.rows[0].min,9);assert.equal(track.rows[0].max,-1.5);
  assert.equal(track.rows[0].color,'#ff0000');assert.equal(track.rows[0].key,'signal');
}
assert.equal(decode(Uint8Array.from([0xd2,0xe5,0xf1,0xf2])),'Тест');
assert.throws(()=>parse(recent.replace('row_count=1','row_count=2')));
assert.throws(()=>parse(recent.replace('type=2','type=88')));
assert.throws(()=>decode(new Uint8Array(32769)));
console.log('Both screen formats, decimal comma, reversed scales, BGR, inactive rows and encoding passed.');
