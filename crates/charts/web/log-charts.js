'use strict';
function logChartModule() {
  const root = document.getElementById('log-charts');
  const ui = {};
  let plotCache, selection=-1, cursorTime=null, resize=null;
  const dashes=[[],[7,4],[2,3],[8,3,2,3],[12,4]];
  const scaleFormat=new Intl.NumberFormat('ru-RU',{useGrouping:false,maximumSignificantDigits:4});
  const timeFormat=new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit'});
  const timeSteps=[10000,15000,30000,60000,120000,240000,300000,600000,900000,1800000,3600000,7200000,14400000,21600000];
  const historySeconds=86400;
  let historyOrigin=null, historyRefresh=0, historyFrame=0, visibleEnd=null;
  const historyDate=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const historyDay=new Intl.DateTimeFormat('ru-RU',{day:'2-digit',month:'2-digit'});
  let rulerMinute=null;
  let library, columns = [], cells = [], loadedMap, anchor = null, generation = 0, saving = false, loading;
  const normalize = s => String(s||'').toLowerCase().replaceAll('ё','е').replace(/[\s_.·-]+/g,'');
  const unit = s => normalize(s).replaceAll('³','3').replaceAll('²','2').replaceAll('×','*');
  const bindingKey = row => JSON.stringify([row.key,unit(row.unit)]);
  const depth = {key:'глубина_забоя',name:'Глубина забоя',label:'Глубина',unit:'м'};
  const titles = {time:'Время',depth:'Глубина',notes:'Заметки',gas:'Газовый состав'};
  const periods = [
    [60,'1 мин'],[180,'3 мин'],[300,'5 мин'],[600,'10 мин'],[900,'15 мин'],[1200,'20 мин'],[1800,'30 мин'],
    ...[1,2,3,4,5,6,7,8,12,24].map(h=>[h*3600,h+' ч']),
  ];
  function resolve(row) {
    if(row.id)return definition(row.id);
    const saved=library.bindings[bindingKey(row)];
    const candidates=map.parameters.filter(p=>unit(p.unit)===unit(row.unit));
    if (saved) return candidates.find(p=>p.id===saved);
    const keys=[row.key,row.name,row.label].map(normalize).filter(Boolean);
    const matches=candidates.filter(p=>[p.id,p.name].some(name=>keys.includes(normalize(name))));
    return matches.length===1 ? matches[0] : undefined;
  }
  function defaultView() {
    const rows=map.parameters.slice(0,32).map(p=>({key:p.id,name:p.name,label:p.name,unit:p.unit,
      min:p.min,max:p.max,color:p.color,pen:1}));
    const out=[{kind:'time',width:.09,rows:[]}];
    for(let i=0;i<rows.length;i+=6) out.push({kind:'curves',width:.24,rows:rows.slice(i,i+6)});
    return out;
  }
  function rowsForBindings() {
    const rows=columns.flatMap(c=>c.kind==='depth'?[depth]:c.rows);
    return [...new Map(rows.map(r=>[r.id||bindingKey(r),r])).values()];
  }
  function selectOptions() {
    ui.view.replaceChildren(new Option('Параметры KERN',''),...Object.keys(library.views)
      .sort((a,b)=>a.localeCompare(b,'ru')).map(n=>new Option(n,n)));
    ui.view.value=library.selected;
    ui.period.value=String(library.seconds||1800);
    updateHistoryRuler();
  }
  function layout() {
    generation++;
    plotCache=null;
    loadedMap=map;
    const originals=library.selected?parseScreenLayout(library.views[library.selected]):defaultView();
    columns=(library.layouts?.[library.selected]||originals).filter(c=>c.width>0);
    selection=Math.min(selection,columns.length-1);
    ui.grid.replaceChildren();
    const totalWidth=columns.reduce((sum,col)=>sum+col.width,0);
    ui.grid.style.gridTemplateColumns=columns.map(c=>'minmax('+(c.kind==='curves'?135:c.kind==='time'?55:43)+'px,'+(100*c.width/totalWidth)+'fr)').join(' ');
    cells=columns.map((col,i)=>{
      const head=element('div','lc-head lc-'+col.kind);
      head.style.gridColumn=String(i+1); head.style.gridRow='1';
      const rows=col.rows.map(row=>{
        const param=resolve(row);
        const name=param?.name||row.label||row.name;
        const line=element('button','lc-row');
        line.type='button';
        line.setAttribute('aria-label','Настройки кривой: '+name);
        line.setAttribute('aria-haspopup','dialog');
        line.onclick=()=>curveEditor(i,col.rows.indexOf(row));
        const caption=element('span','lc-caption');
        const label=element('span','lc-name',name), reading=element('strong','','—');
        const swatch=element('span','lc-swatch');
        const limits=curveRuler();
        const unitLabel=element('span','lc-unit',param?.unit??row.unit);
        paintRuler(limits,f=>row.min+(row.max-row.min)*f);
        applyRowStyle(line,reading,row,null);
        line.title=name+' · '+fmt(row.min)+' → '+fmt(row.max)+' '+(param?.unit??row.unit)+
          (param?'':' · канал не сопоставлен');
        caption.append(swatch,label,reading,unitLabel);
        line.append(caption,limits);head.append(line);
        return {row,param,reading,limits,line};
      });
      if(!rows.length){
        if(col.kind==='curves'){
          const add=editorButton(head,'Добавить кривую…',()=>curveEditor(i,0));
          add.className='lc-empty-curve';add.disabled=!map.parameters.length;
        }else head.append(element('strong','lc-side',titles[col.kind]));
      }
      const canvas=document.createElement('canvas'); canvas.setAttribute('aria-label',titles[col.kind]||'Кривые '+(i+1));
      canvas.style.gridColumn=String(i+1);canvas.style.gridRow='2';
      const plot=element('div','lc-plot'+(col.kind==='curves'?' lc-curve-plot':''));
      plot.style.gridColumn=String(i+1);plot.style.gridRow='2';
      const labels=element('div','lc-overlay');
      plot.append(canvas,labels);
      plot.onclick=e=>{
        if(e.target!==canvas)return;
        selectColumn(i);
        const box=canvas.getBoundingClientRect();
        if(visibleEnd!==null)cursorTime=visibleEnd-intervalMs()*
          (1-Math.max(0,Math.min(1,(e.clientY-box.top)/Math.max(1,box.height-8))));
        repaint();
      };
      if(col.kind==='curves')plot.ondblclick=e=>{if(e.target===canvas)markNearest(i,e);};
      ui.grid.append(head,plot);
      if(i<columns.length-1) addGrip(i);
      return {col,rows,canvas,plot,labels};
    });
    const all=rowsForBindings(), missing=all.filter(r=>!resolve(r)).length;
    ui.bind.textContent=missing?'Каналы · без связи '+missing:'Каналы';
    ui.bind.disabled=!all.length;
    selectColumn(selection);
  }
  function selectColumn(index) {
    selection=index;
    cells.forEach((cell,i)=>cell.plot.classList.toggle('selected',i===index));
    ui.column.disabled=!library;
  }
  function changeLayout(change) {
    const next=columns.map(col=>({...col,auto:!!col.auto,log:!!col.log,numbers:!!col.numbers,
      rows:col.rows.map(row=>({...row,pen:Math.round(row.pen),dash:row.dash||0}))}));
    change(next);
    return action(()=>edit({action:'layout',name:library.selected,columns:next}));
  }
  function addGrip(index) {
    const grip=element('button','lc-grip');
    grip.style.gridColumn=String(index+1);
    grip.setAttribute('aria-label','Ширина колонки '+(index+1));
    function move(delta,finish) {
      const widths=resize.widths.slice();
      const left=widths[index],right=widths[index+1];
      const minLeft=Math.min(left,columns[index].kind==='curves'?135:43);
      const minRight=Math.min(right,columns[index+1].kind==='curves'?135:43);
      const shift=Math.max(minLeft-left,Math.min(right-minRight,delta));
      widths[index]+=shift;widths[index+1]-=shift;
      ui.grid.style.gridTemplateColumns=widths.map(w=>w+'px').join(' ');
      repaint();
      if(finish){
        const original=resize.grid;resize=null;
        if(!shift&&original){ui.grid.style.gridTemplateColumns=original;return;}
        const total=widths.reduce((a,b)=>a+b,0);
        changeLayout(next=>next.forEach((col,i)=>col.width=100*widths[i]/total));
      }
    }
    const widths=()=>cells.map(cell=>cell.plot.getBoundingClientRect().width);
    grip.onpointerdown=e=>{
      if(e.button!==0||saving)return;
      resize={x:e.clientX,widths:widths(),grid:ui.grid.style.gridTemplateColumns};
      grip.setPointerCapture(e.pointerId);
    };
    grip.onpointermove=e=>{if(resize&&grip.hasPointerCapture(e.pointerId))move(e.clientX-resize.x,false);};
    grip.onpointerup=e=>{if(resize&&grip.hasPointerCapture(e.pointerId))move(e.clientX-resize.x,true);};
    grip.onlostpointercapture=()=>{
      if(!resize)return;
      ui.grid.style.gridTemplateColumns=resize.grid;resize=null;repaint();
    };
    grip.onkeydown=e=>{
      if(saving||!['ArrowLeft','ArrowRight'].includes(e.key))return;
      e.preventDefault();resize={widths:widths()};move(e.key==='ArrowLeft'?-16:16,true);
    };
    ui.grid.append(grip);
  }
  function showEditor(title) {
    ui.editor.classList.remove('lc-curve-editor');
    ui.editor.replaceChildren(element('h3','',title));
    if(!ui.editor.open)ui.editor.showModal();
    return ui.editor;
  }
  function editorButton(parent,label,fn) {
    const button=element('button','',label);
    button.onclick=fn;parent.append(button);return button;
  }
  function dialogControls(dialog,apply) {
    const footer=element('div','lc-actions');
    editorButton(footer,'Отмена',()=>dialog.close());
    editorButton(footer,'Применить',()=>{dialog.close();apply();});
    dialog.append(footer);
  }
  function curveRuler() {
    const ruler=element('span','lc-ruler');
    for(let i=1;i<8;i++)ruler.append(element('span'));
    return ruler;
  }
  function paintRuler(ruler,at) {
    [...ruler.children].forEach((label,i)=>label.textContent=at?scaleFormat.format(at((i+1)/8)):'—');
  }
  function applyRowStyle(line,reading,row,value) {
    const height=row.height??32;
    line.style.setProperty('--curve',row.color);
    line.style.setProperty('--row-height',height+'px');
    line.style.setProperty('--reading-size',Math.min(22,13+Math.max(0,Math.floor((height-32)/4)))+'px');
    line.style.setProperty('--ruler-size',Math.min(9,6+(height-10)*3/22)+'px');
    line.style.setProperty('--caption-height-fit',String(Math.min(1,(height-.5)/13)));
    line.classList.toggle('lc-row-compact',height<25);
    line.classList.toggle('lc-color-name',!!row.name_color);
    const rgb=row.color.match(/[a-f0-9]{2}/gi).map(hex=>{
      const c=parseInt(hex,16)/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;
    });
    line.classList.toggle('lc-value-contrast',(.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2])>.18);
    formatReading(reading,row,value);
  }
  function fitCaption(line) {
    const caption=line.firstElementChild;
    const width=line.clientWidth;
    const available=Math.max(1,width-10);
    const needed=caption.scrollWidth;
    const fit=needed>available?String(available/needed):'1';
    if(caption.style.getPropertyValue('--caption-fit')!==fit)caption.style.setProperty('--caption-fit',fit);
    if(line.classList.contains('lc-row-compact')){
      const end=5+Math.min(available,needed);
      [...line.lastElementChild.children].forEach((tick,i)=>
        tick.classList.toggle('lc-tick-covered',end>width*(i+.5)/8));
    }
  }
  function formatReading(reading,row,value) {
    const colored=row.value_color&&value!=null;
    reading.textContent=value!=null&&row.digits!=null ? value.toLocaleString('ru-RU',{
      minimumFractionDigits:row.digits,maximumFractionDigits:row.digits}) : fmt(value);
    reading.classList.toggle('lc-value-colored',!!colored);
  }
  function curveScaleEditor(reference, update) {
    const section=element('section','lc-scale-card');
    const header=element('div','lc-scale-title');
    header.append(element('h4','','Границы шкалы'));
    const tools=element('div','lc-scale-actions');
    const reset=editorButton(tools,'Из калибровки',()=>{
      const p=reference();if(!p)return;
      edges[0].value=p.min;edges[1].value=p.max;setDomain();update();
    });
    const reverse=editorButton(tools,'Развернуть',()=>{
      [edges[0].value,edges[1].value]=[edges[1].value,edges[0].value];
      sync();update();
    });
    reset.type=reverse.type='button';
    header.append(tools);
    const rail=element('div','lc-scale-rail');
    const ticks=element('div','lc-scale-ticks');
    ticks.setAttribute('aria-hidden','true');
    for(let i=0;i<5;i++)ticks.append(element('span'));
    const numbers=element('div','lc-scale-inputs');
    const edges=[],handles=[];
    let low=0,high=1,increment=1;
    for(const [i,name] of ['Левый','Правый'].entries()){
      const field=element('label','lc-edge lc-edge-'+i);
      field.append(element('span','',name+' край'));
      const exact=document.createElement('input');
      exact.type='number';exact.step='any';exact.required=true;
      exact.setAttribute('aria-label',name+' край шкалы');
      exact.oninput=()=>{
        if(exact.valueAsNumber<low||exact.valueAsNumber>high)setDomain();
        else sync();
      };
      exact.onchange=setDomain;
      field.append(exact);numbers.append(field);edges.push(exact);
      const handle=document.createElement('input');
      handle.type='range';handle.min=0;handle.step=1;
      handle.className='lc-scale-handle lc-edge-'+i;
      handle.setAttribute('aria-label',name+' край шкалы, ползунок');
      handle.oninput=e=>{
        e.stopPropagation();
        const value=low+(high-low)*(Number(handle.value)/Number(handle.max));
        exact.value=Number(value.toPrecision(14));
        sync();update();
      };
      rail.append(handle);handles.push(handle);
    }
    function sync(){
      const width=high-low;
      const valid=Number.isFinite(width)&&width>0;
      const steps=valid?Math.max(1,Math.min(1000,Math.round(width/increment))):1;
      const values=edges.map(edge=>edge.valueAsNumber);
      const position=value=>Math.max(0,Math.min(1,(value-low)/width));
      handles.forEach((handle,i)=>{
        const value=values[i];
        handle.disabled=!valid||!Number.isFinite(value);
        if(!handle.disabled){
          handle.max=steps;
          handle.value=Math.round(position(value)*steps);
          handle.setAttribute('aria-valuetext',scaleFormat.format(value));
        }
      });
      const both=valid&&values.every(Number.isFinite);
      rail.style.setProperty('--range-from',both?position(Math.min(...values))*100+'%':'0%');
      rail.style.setProperty('--range-to',both?position(Math.max(...values))*100+'%':'0%');
      [...ticks.children].forEach((tick,i)=>tick.textContent=valid?scaleFormat.format(low+width*i/4):'');
      reset.disabled=!reference();
      reverse.disabled=!values.every(Number.isFinite)||values[0]===values[1];
    }
    function setDomain(){
      const p=reference();
      const anchors=[...edges.map(edge=>edge.valueAsNumber),p?.min,p?.max].filter(Number.isFinite);
      const a=anchors.length?Math.min(...anchors):0,b=anchors.length?Math.max(...anchors):1;
      const span=b-a||Math.max(Math.abs(a)*.1,1);
      const step=span/160;
      const magnitude=10**Math.floor(Math.log10(step));
      const multiple=[1,2,2.5,5,10].find(n=>n*magnitude>=step);
      increment=multiple*magnitude||step;
      low=Math.floor((a-span*.22)/increment)*increment;
      high=Math.ceil((b+span*.22)/increment)*increment;
      if(!Number.isFinite(high-low)||high<=low){low=a;high=b;increment=(high-low)/1000;}
      if(!Number.isFinite(increment)||increment<=0)increment=1;
      sync();
    }
    section.append(header,rail,ticks,numbers);
    return {section,edges,setDomain};
  }

  function curveEditor(index,rowIndex) {
    selectColumn(index);
    const rows=columns[index].rows;
    const previous=rows[rowIndex];
    const heights=new Set(rows.map(row=>row.height??32));
    const commonHeight=heights.size>1?null:(heights.values().next().value??32);
    const dialog=showEditor(previous?'Настройки кривой':'Добавить кривую');
    dialog.classList.add('lc-curve-editor');
    const form=document.createElement('form'),top=element('div','lc-curve-top');
    const styleFields=element('div','lc-curve-fields'),valueFields=element('div','lc-curve-fields');
    function input(fields,label,control,className=''){
      const wrapper=element('label',className,label);
      control.setAttribute('aria-label',label);
      wrapper.append(control);fields.append(wrapper);return control;
    }
    function field(fields,label,type,value,className=''){
      const node=document.createElement('input');node.type=type;node.value=value;
      return input(fields,label,node,className);
    }
    function options(fields,label,values){
      const node=document.createElement('select');
      for(const [key,name] of values)node.add(new Option(name,key));
      return input(fields,label,node);
    }
    const selected=previous&&resolve(previous);
    const channel=document.createElement('select');
    if(previous&&!selected)channel.add(new Option(previous.name+' · из вида',''));
    for(const p of map.parameters)channel.add(new Option(p.name+' · '+p.unit,p.id));
    if(selected)channel.value=selected.id;
    input(top,'Параметр',channel);
    const color=field(top,'Цвет линии','color','','lc-color-control');
    const scaleEditor=curveScaleEditor(()=>definition(channel.value),preview);
    const [min,max]=scaleEditor.edges;
    const pen=options(styleFields,'Толщина',[[1,'1 пикс.'],[2,'2 пикс.'],[3,'3 пикс.'],[4,'4 пикс.']]);
    const dash=options(styleFields,'Тип линии',['Сплошная','Штриховая','Точечная','Штрих-точка','Длинный штрих'].map((name,i)=>[i,name]));
    const digits=options(valueFields,'Знаков после запятой',[['','Авто'],...Array.from({length:7},(_,i)=>[i,String(i)])]);
    const height=field(valueFields,'Высота всех строк колонки, пикс.','number',commonHeight??'');
    height.min=10;height.max=76;height.step=1;
    if(commonHeight===null)height.placeholder='Разная высота';
    const nameColor=field(valueFields,'Название в цвет линии','checkbox','on','lc-value-option');
    const valueColor=field(valueFields,'Число в цвет линии','checkbox','on','lc-value-option');
    const appearance=element('div','lc-appearance');
    for(const [name,fields] of [['Линия',styleFields],['Показания',valueFields]]){
      const group=element('section','lc-appearance-group');
      group.append(element('h4','',name),fields);appearance.append(group);
    }
    const example=element('div','lc-preview');
    example.append(element('small','','Предпросмотр'));
    const line=element('div','lc-row'),caption=element('div','lc-caption');
    const sampleSwatch=element('span','lc-swatch'),label=element('span','lc-name'),reading=element('strong'),u=element('span','lc-unit');
    const ruler=curveRuler(),stroke=element('div','lc-stroke');
    caption.append(sampleSwatch,label,reading,u);line.append(caption,ruler);example.append(line,stroke);
    const sample=document.createElement('canvas');sample.width=360;sample.height=20;stroke.append(sample);
    const footer=element('div','lc-actions');
    const error=element('div','lc-curve-error');error.setAttribute('role','alert');
    if(previous)editorButton(footer,'Убрать кривую',()=>{
      dialog.close();changeLayout(next=>next[index].rows.splice(rowIndex,1));
    }).type='button';
    editorButton(footer,'Отмена',()=>dialog.close()).type='button';
    const submit=element('button','lc-apply','Применить');submit.type='submit';footer.append(submit);
    form.append(top,scaleEditor.section,appearance,example,error,footer);dialog.append(form);
    const checked=()=>previous&&channel.value===(selected?.id||'');
    function channelFields(){
      const p=definition(channel.value);
      min.value=checked()?previous.min:p?.min??'';
      max.value=checked()?previous.max:p?.max??'';
      scaleEditor.setDomain();
    }
    const initial=definition(channel.value);
    channelFields();
    color.value=previous?.color||initial?.color||'#4559a4';
    pen.value=previous?.pen||1;dash.value=previous?.dash||0;
    digits.value=previous?.digits??'';
    nameColor.checked=!!previous?.name_color;valueColor.checked=!!previous?.value_color;
    function draft(){
      const p=definition(channel.value);
      const base=checked()?previous:{id:p?.id,key:p?.id,name:p?.name,unit:p?.unit};
      return {...base,label:base.label||base.name,min:min.valueAsNumber,max:max.valueAsNumber,
        color:color.value,pen:Number(pen.value),dash:Number(dash.value),
        height:height.value===''?(previous?.height??commonHeight??32):height.valueAsNumber,
        digits:digits.value===''?null:Number(digits.value),
        name_color:nameColor.checked,value_color:valueColor.checked};
    }
    function preview(){
      const row=draft(),latest=current(channel.value);
      error.textContent='';
      const selected=definition(channel.value);
      label.textContent=selected?.name||row.label||'—';u.textContent=selected?.unit??row.unit??'';
      if(Number.isFinite(row.height))applyRowStyle(line,reading,row,latest?.quality==='good'?latest.value:null);
      const scale=chartScale(row,{log:columns[index].log},[]);
      paintRuler(ruler,scale?.at);
      fitCaption(line);
      const ctx=sample.getContext('2d');ctx.clearRect(0,0,sample.width,sample.height);
      ctx.strokeStyle=row.color;ctx.lineWidth=row.pen;ctx.setLineDash(dashes[row.dash]);
      ctx.beginPath();ctx.moveTo(0,10);ctx.lineTo(sample.width,10);ctx.stroke();
      submit.disabled=!row.key;
    }
    channel.onchange=()=>{channelFields();preview();};
    form.oninput=()=>{error.textContent='';preview();};
    form.onsubmit=e=>{
      e.preventDefault();
      const row=draft();
      if(row.min===row.max){error.textContent='Края шкалы должны отличаться.';return;}
      const editedScale=checked()&&(row.min!==previous.min||row.max!==previous.max);
      if(columns[index].log&&editedScale&&(row.min<=0||row.max<=0)){
        error.textContent='Для логарифмической шкалы оба края должны быть больше нуля.';return;
      }
      dialog.close();changeLayout(next=>{
        const curves=next[index].rows;
        if(previous)curves[rowIndex]=row;else curves.push(row);
        if(height.value!==''&&row.height!==commonHeight){
          for(const curve of curves)curve.height=row.height;
        }
      });
    };
    preview();channel.focus();
  }
  function columnMenu() {
    const index=selection,col=columns[index];
    const charts=columns.filter(track=>track.kind==='curves');
    const chartWidth=charts.length?charts.reduce((sum,track)=>sum+track.width,0)/charts.length:.24;
    const dialog=showEditor('Колонки');
    const grid=element('div','lc-menu');dialog.append(grid);
    editorButton(grid,'Добавить колонку графиков',()=>{
      dialog.close();
      const last=columns.findLastIndex(track=>track.kind==='curves');
      const insertAt=col?.kind==='curves'?index+1:(last>=0?last+1:columns.length);
      changeLayout(next=>{
        next.splice(insertAt,0,{kind:'curves',width:chartWidth,rows:[],auto:false,log:false,numbers:false});
        selection=insertAt;
      });
    }).disabled=columns.length>=32;
    editorButton(grid,'Выровнять ширину колонок графиков',()=>{
      dialog.close();
      changeLayout(next=>{for(const track of next)if(track.kind==='curves')track.width=chartWidth;});
    }).disabled=charts.length<2;
    const confirm=(title,onConfirm)=>dialogControls(showEditor(title),onConfirm);
    if(col?.kind==='curves'){
      grid.append(element('strong','lc-menu-section','Выбранная колонка '+(index+1)));
      editorButton(grid,'Добавить график…',()=>curveEditor(index,col.rows.length)).disabled=col.rows.length>=64||!map.parameters.length;
      for(const [field,title] of [['log','Логарифмическая шкала'],['auto','Автодиапазоны'],['numbers','Числовые значения']]){
        const button=editorButton(grid,title,()=>{dialog.close();changeLayout(next=>next[index][field]=!col[field]);});
        button.setAttribute('aria-pressed',String(!!col[field]));
      }
      editorButton(grid,'Очистить колонку…',()=>confirm('Убрать все кривые из колонки?',()=>
        changeLayout(next=>next[index].rows=[]))).disabled=!col.rows.length;
      editorButton(grid,'Удалить колонку…',()=>confirm('Удалить колонку из вида?',()=>
        changeLayout(next=>next.splice(index,1)))).disabled=columns.length===1;
    }
    if(library.layouts?.[library.selected])editorButton(grid,'Восстановить исходный вид…',()=>confirm(
      'Восстановить исходную раскладку?',()=>action(()=>edit({action:'layout',name:library.selected,columns:null}))));
    editorButton(grid,'Закрыть',()=>dialog.close());
  }
  async function edit(action) {
    const result=await api('screen-views',{revision:library.revision,...action});
    library=result.library; selectOptions(); layout();
  }
  async function action(fn) {
    if(saving) return;
    saving=true;ui.bar.inert=true;ui.dialog.inert=true;ui.grid.inert=true;
    try {ui.notice.textContent='';await fn();}
    catch(error) {
      ui.notice.textContent=error.message;
      if(error.code==='revision_conflict') library=(await api('screen-views')).library;
      if(library){selectOptions();layout();}
    } finally {saving=false;ui.bar.inert=false;ui.dialog.inert=false;ui.grid.inert=false;}
    if(tab==='log-charts') refresh();
  }
  function bindDialog() {
    ui.list.replaceChildren();
    for(const row of rowsForBindings().filter(row=>!row.id)){
      const label=element('label','',row.name+' ('+row.unit+')');
      const select=document.createElement('select');
      const automatic=resolve(row);
      select.append(new Option('Автоподбор',''),...map.parameters.filter(p=>unit(p.unit)===unit(row.unit))
        .map(p=>new Option(p.name+' · '+p.id,p.id)));
      select.value=library.bindings[bindingKey(row)]||'';
      if(!select.value && automatic)select.options[0].text='Автоподбор · '+automatic.name;
      select.onchange=()=>action(async()=>{await edit({action:'bind',key:bindingKey(row),id:select.value});bindDialog();});
      label.append(select);ui.list.append(label);
    }
    if(!ui.dialog.open)ui.dialog.showModal();
  }
  function mount() {
    ui.bar=element('div','lc-tools');
    function control(label,node) {
      const wrapper=element('label','',label);wrapper.append(node);ui.bar.append(wrapper);return node;
    }
    ui.period=control('Время',document.createElement('select'));
    for(const [n,label] of periods)ui.period.add(new Option(label,n));
    ui.view=control('Вид',document.createElement('select'));
    const button=(label,fn)=>{const b=element('button','',label);b.onclick=fn;ui.bar.append(b);return b;};
    const files=document.createElement('input');files.type='file';files.multiple=true;files.accept='.scr';files.hidden=true;
    button('Открыть .scr…',()=>files.click());ui.bar.append(files);
    files.onchange=()=>action(async()=>{
      const errors=[];
      for(const file of files.files)try{
        if(file.size>32768)throw Error('Файл больше 32 КиБ');
        const text=decodeScreenFile(await file.arrayBuffer());parseScreenLayout(text);
        await edit({action:'import',name:file.name,text});
      }catch(e){errors.push(file.name+' — '+e.message);}
      files.value='';if(errors.length)throw Error(errors.join(' · '));
    });
    const saveOptions=()=>action(()=>edit({action:'select',name:ui.view.value,seconds:Number(ui.period.value)}));
    ui.view.onchange=saveOptions;ui.period.onchange=saveOptions;
    ui.bind=button('Каналы',bindDialog);
    ui.column=button('Колонки ⋯',columnMenu);ui.column.disabled=true;
    const pageStep=()=>Number(ui.period.value)/2;
    const historyStep=()=>Math.max(1,Number(ui.period.value)/12);
    button('← Раньше',()=>moveHistory(pageStep()));ui.live=button('Сейчас',()=>setHistory(0));
    button('Позже →',()=>moveHistory(-pageStep()));
    ui.historyStamp=element('time','lc-history-stamp');ui.historyStamp.hidden=true;ui.bar.append(ui.historyStamp);
    ui.history=document.createElement('input');
    ui.history.type='range';ui.history.min=0;ui.history.max=historySeconds;ui.history.step=1;
    ui.history.value=historySeconds;ui.history.className='lc-history';
    ui.history.setAttribute('aria-label','Позиция в истории за сутки');
    ui.history.setAttribute('aria-orientation','vertical');
    ui.history.oninput=()=>setHistory(historySeconds-Number(ui.history.value));
    ui.history.onkeydown=e=>{
      switch(e.key){
        case 'ArrowUp': case 'ArrowLeft': moveHistory(historyStep());break;
        case 'ArrowDown': case 'ArrowRight': moveHistory(-historyStep());break;
        case 'PageUp':moveHistory(pageStep());break;
        case 'PageDown':moveHistory(-pageStep());break;
        case 'Home':setHistory(historySeconds);break;
        case 'End':setHistory(0);break;
        default:return;
      }
      e.preventDefault();
    };
    const historyBar=element('div','lc-history-bar');
    historyBar.setAttribute('role','group');
    historyBar.setAttribute('aria-label','Шкала истории за сутки');
    historyBar.append(element('span','lc-history-limit','−24 ч'));
    ui.older=editorButton(historyBar,'▲',()=>moveHistory(historyStep()));
    ui.older.setAttribute('aria-label','Раньше по истории');ui.older.title='Раньше по истории';
    const track=element('div','lc-history-track');
    ui.ruler=element('div','lc-history-ruler');
    ui.rulerTicks=element('div','lc-history-ticks');
    ui.rulerWindow=element('div','lc-history-window');ui.rulerWindow.setAttribute('aria-hidden','true');
    ui.ruler.append(ui.rulerTicks,ui.rulerWindow);
    track.append(ui.ruler,ui.history);historyBar.append(track);
    historyBar.append(element('span','lc-history-limit','Сейчас'));
    ui.newer=editorButton(historyBar,'▼',()=>moveHistory(-historyStep()));
    ui.newer.setAttribute('aria-label','Позже по истории');ui.newer.title='Позже по истории';
    ui.notice=element('div','lc-notice');ui.notice.setAttribute('role','status');
    ui.grid=element('div','lc-grid');const scroll=element('div','lc-scroll');scroll.append(ui.grid);
    const body=element('div','lc-body');body.append(scroll,historyBar);
    body.addEventListener('wheel',e=>{
      if(!library||saving||resize||e.ctrlKey||e.metaKey||e.shiftKey||!e.deltaY||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;
      e.preventDefault();
      const unit=e.deltaMode===1?16:e.deltaMode===2?body.clientHeight:1;
      const turns=Math.max(-4,Math.min(4,e.deltaY*unit/120));
      moveHistory(-turns*historyStep());
    },{passive:false});
    updateHistoryControl();
    ui.dialog=document.createElement('dialog');ui.dialog.className='lc-dialog';
    ui.list=element('div','lc-bindings');const done=element('button','','Готово');done.onclick=()=>ui.dialog.close();
    ui.dialog.append(element('h3','','Сопоставление каналов'),ui.list,done);
    ui.editor=document.createElement('dialog');ui.editor.className='lc-dialog lc-editor';
    root.append(ui.bar,ui.notice,body,ui.dialog,ui.editor);
  }
  const endTime=()=>Math.max(0,...snapshot.parameters.map(p=>p.received_unix_ms||0))||Date.now();
  const intervalMs=()=>Number(ui.period.value)*1000;
  const targetEnd=()=>anchor??endTime();
  function historyAge() {
    return historyOrigin===null?0:(historyOrigin-anchor)/1000;
  }
  function updateHistoryControl() {
    const age=historyAge(), live=anchor===null;
    const when=live?'Текущие показания':historyDate.format(anchor);
    ui.live.classList.toggle('active',live);
    ui.live.title=when;
    ui.history.value=historySeconds-Math.round(age);
    ui.history.setAttribute('aria-valuetext',when);
    ui.history.classList.toggle('lc-history-past',!live);
    ui.historyStamp.hidden=live;
    if(!live){
      ui.historyStamp.dateTime=new Date(anchor).toISOString();
      ui.historyStamp.textContent='История до '+when;
    }
    ui.older.disabled=age>=historySeconds;
    ui.newer.disabled=live;
    updateHistoryRuler();
  }
  function updateHistoryRuler() {
    const origin=historyOrigin??endTime();
    const span=historySeconds*1000;
    const minute=Math.floor(origin/60000);
    if(minute!==rulerMinute){
      rulerMinute=minute;
      const oldest=origin-span, date=new Date(origin);
      const ticks=[];
      for(let day=-2;day<=0;day++){
        for(const hour of [0,6,12,18]){
          const at=new Date(date.getFullYear(),date.getMonth(),date.getDate()+day,hour).getTime();
          if(at<oldest||at>origin)continue;
          const tick=element('button','lc-history-tick',hour===0?historyDay.format(at):timeFormat.format(at));
          tick.type='button';
          const title='Показать историю до '+historyDate.format(at);
          tick.title=title;tick.setAttribute('aria-label',title);
          if(hour===0)tick.classList.add('lc-history-date');
          tick.style.top=(at-oldest)*100/span+'%';
          tick.onclick=()=>{
            const latest=historyOrigin??endTime();
            setHistory((latest-at)/1000,latest);
          };
          ticks.push(tick);
        }
      }
      ui.rulerTicks.replaceChildren(...ticks);
    }
    const end=1-historyAge()/historySeconds;
    const start=Math.max(0,end-intervalMs()/span);
    ui.rulerWindow.style.top=start*100+'%';
    ui.rulerWindow.style.height=(end-start)*100+'%';
  }
  function moveHistory(seconds) {
    setHistory(historyAge()+seconds);
  }
  function setHistory(age,origin=endTime()) {
    if(!library||!Number.isFinite(age))return;
    age=Math.max(0,Math.min(historySeconds,age));
    if(Math.abs(age-historyAge())<.001)return;
    if(age===0){anchor=null;historyOrigin=null;}
    else {
      historyOrigin??=origin;
      anchor=historyOrigin-age*1000;
    }
    cursorTime=null;
    updateHistoryControl();
    animateHistory();
    refreshHistory();
  }
  function containsWindow(cache,to) {
    return cache&&cache.from<=Math.round(to-intervalMs())&&cache.to>=Math.round(to);
  }
  function refreshHistory() {
    if(historyRefresh)return;
    historyRefresh=setTimeout(()=>{
      historyRefresh=0;
      const item=uiModule('log-charts');
      if(!item?.active||document.hidden||!uiCanUse(item.id))return;
      if(item.busy)refreshHistory();
      else uiInvoke(item,'tick');
    },55);
  }
  function stopHistoryMotion() {
    clearTimeout(historyRefresh);historyRefresh=0;
    cancelAnimationFrame(historyFrame);historyFrame=0;
  }
  function animateHistory() {
    if(!plotCache||historyFrame)return;
    if(visibleEnd===null||matchMedia('(prefers-reduced-motion: reduce)').matches){
      visibleEnd=targetEnd();repaint();return;
    }
    let previous=performance.now()-16;
    const frame=stamp=>{
      if(tab!=='log-charts'||document.hidden){historyFrame=0;return;}
      const elapsed=stamp-previous;
      if(elapsed<25){historyFrame=requestAnimationFrame(frame);return;}
      previous=stamp;
      const to=targetEnd(),delta=to-visibleEnd;
      const tolerance=intervalMs()/Math.max(150,ui.grid.clientHeight*5);
      visibleEnd+=delta*(1-Math.exp(-Math.min(elapsed,80)/48));
      if(Math.abs(to-visibleEnd)<=tolerance)visibleEnd=to;
      if(visibleEnd!==to){repaint(false);historyFrame=requestAnimationFrame(frame);}
      else{historyFrame=0;repaint();}
    };
    historyFrame=requestAnimationFrame(frame);
  }
  function repaint(details=true) {
    if(!plotCache||visibleEnd===null)return;
    const from=visibleEnd-intervalMs();
    if(from>=plotCache.to||visibleEnd<=plotCache.from)return;
    for(const cell of cells)drawCell(cell,plotCache.series,from,visibleEnd,details);
  }
  function pointIndex(points,time) {
    let low=0,high=points.length;
    while(low<high){
      const middle=(low+high)>>>1;
      if(points[middle][0]<=time)low=middle+1;
      else high=middle;
    }
    return low-1;
  }
  async function markNearest(index,event) {
    const cell=cells[index],box=cell.canvas.getBoundingClientRect();
    let nearest=null,best=13;
    const px=event.clientX-box.left,py=event.clientY-box.top;
    for(const track of cell.rows){
      let last=null;
      for(const p of track.points||[]){
        if(p[1]==null||!p[2]||!track.project){last=null;continue;}
        const [x,y]=track.project(p);
        if(!Number.isFinite(x)||x<0||x>box.width||y<0||y>box.height-8){last=null;continue;}
        let distance=Math.hypot(x-px,y-py),point=p;
        if(last){
          const dx=x-last.x,dy=y-last.y,length=dx*dx+dy*dy;
          if(length>0){
            const f=Math.max(0,Math.min(1,((px-last.x)*dx+(py-last.y)*dy)/length));
            const toLine=Math.hypot(last.x+f*dx-px,last.y+f*dy-py);
            if(toLine<distance){distance=toLine;if(f<.5)point=last.p;}
          }
        }
        if(distance<best){best=distance;nearest={id:track.param.id,p:point};}
        last={x,y,p};
      }
    }
    if(!nearest){ui.notice.textContent='Дважды нажмите ближе к кривой.';return;}
    const saved=await addPersistentFlag(nearest);
    ui.notice.textContent=saved?'':(annotationState.error||'Флажок не сохранён');
    repaint();
  }
  function chartScale(row,col,points,start=0,end=points.length-1) {
    let a=row.min,b=row.max;
    let lo=Infinity,hi=-Infinity;
    if(col.auto||(col.log&&(a<=0||b<=0))){
      for(let i=start;i<=end;i++){
        const value=points[i][1];
        if(value==null||(col.log&&value<=0))continue;
        lo=Math.min(lo,value);hi=Math.max(hi,value);
      }
    }
    if(lo<=hi){
      if(col.log){
        lo=10**Math.floor(Math.log10(lo));hi=10**Math.ceil(Math.log10(hi));
        if(lo===hi){lo/=10;hi*=10;}
      }else{
        const pad=Math.max((hi-lo)*.08,Math.abs(hi)*.001,.001);
        lo-=pad;hi+=pad;
      }
      [a,b]=row.min>row.max?[hi,lo]:[lo,hi];
    }
    if(a===b||col.log&&(a<=0||b<=0))return null;
    const transform=col.log?Math.log: v=>v;
    const from=transform(a),to=transform(b);
    if(!Number.isFinite(to-from)||to===from)return null;
    return {
      fraction:value=>(transform(value)-from)/(to-from),
      at:f=>col.log?Math.exp(from+(to-from)*f):a+(b-a)*f,
    };
  }
  function showFlag(cell,keep,track,flag,x,y) {
    const key=flag.id+':'+flag.raw+':'+cell.rows.indexOf(track);
    keep.add(key);
    let button=[...cell.labels.children].find(label=>label.dataset.flag===key);
    if(!button){
      button=element('button','lc-flag',fmt(flag.value)+' '+track.row.unit);
      button.dataset.flag=key;button.title='Двойной клик — убрать флажок';
      button.ondblclick=async e=>{
        e.stopPropagation();
        if(!await removePersistentFlag(flag))ui.notice.textContent=annotationState.error;
        repaint();
      };
      cell.labels.append(button);
    }
    button.style.setProperty('--curve',track.row.color);
    const left=Math.max(0,Math.min(cell.canvas.clientWidth-button.offsetWidth,x+11));
    const top=Math.max(1,Math.min(cell.canvas.clientHeight-button.offsetHeight,y+8));
    button.style.left=left+'px';button.style.top=top+'px';
    return {left,top};
  }
  function drawCell(cell,series,from,to,details) {
    const {canvas,col}=cell,w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const ratio=Math.min(devicePixelRatio||1,2);
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
      canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    }
    const ctx=canvas.getContext('2d');ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);
    const plotHeight=h-8;
    const y=t=>(t-from)/(to-from)*plotHeight;
    const target=(to-from)/Math.max(2,Math.floor(plotHeight/51));
    const step=timeSteps.find(value=>value>=target)??timeSteps.at(-1);
    const depthPoints=col.kind==='depth'?(series.get(resolve(depth)?.id)||[]):[];
    ctx.font='11px Segoe UI';ctx.fillStyle='#283848';ctx.lineWidth=1;ctx.strokeStyle='#a5adb5';
    ctx.setLineDash([2,3]);ctx.beginPath();
    for(let t=Math.ceil(from/step)*step;t<=to;t+=step){
      const offset=Math.floor(y(t))+.5;
      const top=Math.max(11,Math.min(plotHeight-3,offset-3));
      ctx.moveTo(0,offset);ctx.lineTo(w,offset);
      if(col.kind==='time')ctx.fillText(step<60000?time(t):timeFormat.format(t),3,top,w-6);
      if(col.kind==='depth'){
        const point=depthPoints[pointIndex(depthPoints,t)];
        if(point&&point[1]!=null&&t-point[0]<step)ctx.fillText(fmt(point[1]),3,top,w-6);
      }
    }
    if(col.kind==='curves')for(let i=1;i<8;i++){
      const x=Math.floor(i*w/8)+.5;ctx.moveTo(x,0);ctx.lineTo(x,plotHeight);
    }
    ctx.stroke();ctx.setLineDash([]);
    if(col.kind==='notes')for(const flag of flags.filter(f=>f.t>=from&&f.t<=to))
      ctx.fillText('◆ '+fmt(flag.value),2,Math.max(12,y(flag.t)),w-3);
    if(col.kind==='gas'){ctx.fillText('Нет данных',3,16,w-6);return;}
    const keep=new Set();
    if(col.numbers&&cursorTime!==null&&cursorTime>=from&&cursorTime<=to){
      ctx.strokeStyle='#657283';ctx.beginPath();
      ctx.moveTo(0,y(cursorTime));ctx.lineTo(w,y(cursorTime));ctx.stroke();
    }
    for(const track of cell.rows){
      const {row,param,reading,limits,line}=track;
      const points=series.get(param?.id)||[];track.points=points;track.project=null;
      const before=pointIndex(points,from),end=pointIndex(points,to);
      const start=Math.max(0,before);
      if(details||track.scale===undefined){
        const sample=anchor===null?current(param?.id):null;
        let value=anchor===null?(sample?.quality==='good'?sample.value:null):points[end]?.[1];
        if(col.numbers&&cursorTime!==null&&cursorTime>=from&&cursorTime<=to){
          const point=points[pointIndex(points,cursorTime)];
          value=point&&cursorTime-point[0]<=step?point[1]:null;
        }
        formatReading(reading,row,value);
        fitCaption(line);
        const first=before>=0&&points[before][0]<from?before+1:start;
        track.scale=chartScale(row,col,points,first,end);
        paintRuler(limits,track.scale?.at);
      }
      const scale=track.scale;
      if(!scale)continue;
      const project=([t,v])=>[scale.fraction(v)*w,y(t)];track.project=project;
      ctx.strokeStyle=row.color;ctx.fillStyle=row.color;ctx.lineWidth=row.pen;
      ctx.setLineDash(dashes[row.dash||0]);ctx.beginPath();let joined=false;
      for(let i=start;i<=end;i++){
        const p=points[i];
        if(p[1]==null){joined=false;continue;}
        const [x,y]=project(p);
        if(!Number.isFinite(x)){joined=false;continue;}
        if(joined)ctx.lineTo(x,y);else {ctx.moveTo(x,y);ctx.fillRect(x-1,y-1,2,2);}
        joined=true;
      }
      ctx.stroke();ctx.setLineDash([]);
      const lastPoint=points[end];
      if(lastPoint?.[1]!=null&&lastPoint[0]>=from){
        const x=Math.max(4,Math.min(w-4,project(lastPoint)[0]));
        if(Number.isFinite(x)){
          ctx.beginPath();ctx.moveTo(x,plotHeight);ctx.lineTo(x-3,h-1);ctx.lineTo(x+3,h-1);ctx.fill();
        }
      }
      for(const flag of flags.filter(f=>f.id===param?.id&&f.t>=from&&f.t<=to)){
        const [x,y]=project([flag.t,flag.value]);
        if(!Number.isFinite(x)||x<0||x>w)continue;
        const {left,top}=showFlag(cell,keep,track,flag,x,y);
        ctx.lineWidth=1;ctx.strokeRect(x-2,y-2,4,4);
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(left,top);ctx.stroke();
      }
    }
    for(const label of [...cell.labels.children])if(!keep.has(label.dataset.flag))label.remove();
  }

  async function tick(item) {
    if(!library){
      loading ??= api('screen-views').then(r=>{library=r.library;selectOptions();layout();}).finally(()=>{loading=null;});
      await loading;
    }
    if(!item.active||document.hidden||saving)return;
    if(resize)return;
    if(loadedMap!==map)layout();
    if(anchor===null)updateHistoryRuler();
    const epoch=item.epoch,version=generation,to=targetEnd(),span=intervalMs();
    const pixels=Math.min(1024,Math.max(32,ui.grid.clientHeight));
    const key=version+':'+pixels;
    if(plotCache?.key===key&&containsWindow(plotCache,to)){
      if(!historyFrame){visibleEnd=to;repaint();}
      return;
    }
    const ids=[...new Set(rowsForBindings().map(row=>resolve(row)?.id).filter(Boolean))];
    // The Rust plot API accepts at most one day per request.
    const pad=Math.min(span/2,(86400000-span)/2);
    const from=Math.round(to-span-pad),until=Math.round(Math.min(endTime(),to+pad));
    const series=new Map();
    let truncated=false;
    for(let i=0;i<ids.length;i+=8){
      let reply;
      try { reply=await api('log-plot',{from_ms:from,to_ms:until,pixels,parameters:ids.slice(i,i+8)}); }
      catch(error){
        if(item.epoch!==epoch||!item.active)return;
        if(error.code==='module_disabled'){await refreshUIModules(true);return;}
        throw error;
      }
      if(item.epoch!==epoch||version!==generation||!item.active)return;
      // A large jump can make the old request irrelevant before all channels are read.
      const currentEnd=targetEnd();
      if(currentEnd<=from||currentEnd-span>=until){refreshHistory();return;}
      if(reply.truncated)truncated=true;
      for(const s of reply.series)series.set(s.id,s.points);
    }
    plotCache={key,series,from,to:until};
    for(const cell of cells)for(const track of cell.rows)track.scale=undefined;
    if(!historyFrame||visibleEnd===null)visibleEnd=targetEnd();
    repaint();
    if(anchor!==null&&!containsWindow(plotCache,targetEnd()))refreshHistory();
    if(truncated)ui.notice.textContent='Доступна часть истории. Можно уменьшить интервал.';
    else if(ui.notice.textContent.startsWith('Доступна часть истории'))ui.notice.textContent='';
  }
  return {id:'log-charts',title:'Графики · Лента',settingsTitle:'Графики · Лента',screen:'log-charts',
    renderer:true,controllable:true,settings:renderReadOnlyUISettings,mount,
    activate:item=>{ui.bar.inert=false;ui.grid.hidden=false;return uiInvoke(item,'tick');},tick,
    deactivate:()=>{generation++;stopHistoryMotion();if(ui.dialog?.open)ui.dialog.close();if(ui.editor?.open)ui.editor.close();},
    disable:()=>{
      if(ui.bar)ui.bar.inert=true;
      if(ui.grid){ui.grid.hidden=true;ui.grid.replaceChildren();}
      cells=[];loadedMap=null;plotCache=null;visibleEnd=null;
    },
  };
}
