import { useMemo, useRef } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';

export type Ponto = { id: string; lat: number; lon: number; rotulo: string; arrastavel?: boolean };

// o mesmo mapa do PWA (MapLibre + OpenFreeMap); precisa de internet
function pagina(percursos: [number, number][][], pontos: Ponto[]) {
  const dados = JSON.stringify({ percursos, pontos }).replace(/</g, '\\u003c');
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no">
<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.css">
<style>html,body,#m{margin:0;height:100%;background:#e4ecf8;font:16px sans-serif;color:#47557a}
.pino{width:30px;height:30px;border:3px solid #fff;border-radius:50%;background:#0c1a3a;color:#fff;font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 10px rgba(12,26,58,.35)}
p{text-align:center;padding:90px 20px;margin:0}</style></head><body><div id="m"></div>
<script src="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.js"></script>
<script>
var d=${dados};
if(!window.maplibregl){document.getElementById('m').innerHTML='<p>Sem internet para o mapa.</p>'}else{
var todos=[].concat.apply([],d.percursos).concat(d.pontos.map(function(p){return[p.lon,p.lat]}));
var lim=new maplibregl.LngLatBounds();todos.forEach(function(c){lim.extend(c)});
var op={container:'m',style:'https://tiles.openfreemap.org/styles/positron',attributionControl:{compact:true}};
if(todos.length){op.bounds=lim;op.fitBoundsOptions={padding:50,maxZoom:17}}else{op.center=[-34.8641,-7.1195];op.zoom=11}
var mapa=new maplibregl.Map(op);
mapa.on('load',function(){
mapa.addSource('percurso',{type:'geojson',data:{type:'Feature',properties:{},geometry:{type:'MultiLineString',coordinates:d.percursos.filter(function(p){return p.length>1})}}});
mapa.addLayer({id:'percurso',type:'line',source:'percurso',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#1546d6','line-width':5}});
});
d.pontos.forEach(function(p){
var e=document.createElement('div');e.className='pino';e.textContent=p.rotulo;
var m=new maplibregl.Marker({element:e,draggable:!!p.arrastavel}).setLngLat([p.lon,p.lat]).addTo(mapa);
m.on('dragend',function(){var c=m.getLngLat();window.ReactNativeWebView.postMessage(JSON.stringify({id:p.id,lat:c.lat,lon:c.lng}))});
});}
</script></body></html>`;
}

export function Mapa({ percursos, pontos, mover }: {
  percursos: [number, number][][];
  pontos: Ponto[];
  mover?: (id: string, lat: number, lon: number) => void;
}) {
  const html = useMemo(() => pagina(percursos, pontos), [JSON.stringify(percursos), JSON.stringify(pontos)]);
  const aoMover = useRef(mover);
  aoMover.current = mover;

  return (
    <View style={{ height: 250, backgroundColor: '#E4ECF8' }}>
      <WebView
        source={{ html, baseUrl: 'https://localhost/' }}
        originWhitelist={['*']}
        nestedScrollEnabled
        onShouldStartLoadWithRequest={(r) => !r.isTopFrame || r.url.startsWith('https://localhost') || r.url === 'about:blank'}
        onMessage={(e) => {
          const { id, lat, lon } = JSON.parse(e.nativeEvent.data);
          aoMover.current?.(id, lat, lon);
        }}
      />
    </View>
  );
}
