'use strict';
function renderChartSettings(content){
 if(!appearanceDraft){content.append(element('p','error',appearanceLoadError||'Настройки графиков недоступны'));return;}
  content.append(element('p','muted','Плитка и границы дорожек. Изменения видны сразу; сохранение — отдельной кнопкой.'));
  const preview=element('canvas');preview.id='appearancePreview';preview.setAttribute('aria-label','Предпросмотр двух соседних графиков');content.append(preview);
  for(const [id,label,hint] of [['tile_left','Градиент слева','Яркость левого края'],['tile_right','Градиент справа','Яркость правого края'],['tile_overall','Общий градиент','Интенсивность перехода и оттенков плитки']]){
   const row=element('label','appearanceSlider'),caption=element('span'),output=element('output','',appearanceDraft[id]+'%'),input=element('input');input.type='range';input.min='0';input.max='100';input.step='1';input.value=appearanceDraft[id];input.id='appearance-'+id;input.setAttribute('aria-label',label);output.htmlFor=input.id;caption.append(element('span','',label),output);input.oninput=()=>{appearanceDraft[id]=Number(input.value);chartAppearance={...appearanceDraft};output.textContent=input.value+'%';settingsEdited('charts');redrawAppearance();};row.append(caption,input,element('small','muted',hint));content.append(row);
  }

}

function drawAppearancePreview(){
 const canvas=$('#appearancePreview');if(!canvas||!$('#appSettings').open)return;
 const ratio=uPlot.pxRatio,width=Math.round(canvas.clientWidth*ratio),height=Math.round(canvas.clientHeight*ratio);if(width<1||height<1)return;
 if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
 const ctx=canvas.getContext('2d');previewTracks=previewTracks.length?previewTracks:[{from:1700000000000,to:1700000300000,tileSeed:17},{from:1700000000000,to:1700000300000,tileSeed:18}];
 previewTracks.forEach((item,i)=>{const left=i*width/2,w=width/2;tileGrid(item,{ctx,bbox:{left,top:0,width:w,height},valToPos:t=>(t-item.from)/(item.to-item.from)*height});ctx.strokeStyle=i?'#83a598':'#fabd2f';ctx.lineWidth=1.5*ratio;ctx.beginPath();for(let y=0;y<=height;y+=4*ratio){const x=left+w*(.45+.12*Math.sin(y/ratio/24+i));if(y===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.stroke();});
}
