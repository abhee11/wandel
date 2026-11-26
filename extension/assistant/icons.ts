/** Icons and logos are SVG or small images inside buttons, links and headers. The page description lists HTML
 * elements only, so without this the planner never sees an icon's colours and cannot recolour it: the label changes
 * and the icon stays as it was. Each icon is reported once, on the nearest element the description already holds. */
const SHAPES='path,circle,rect,ellipse,line,polyline,polygon,text,tspan,use';
const unpainted=(value:string)=>!value||value==='none'||value==='transparent'||value==='rgba(0, 0, 0, 0)'||value.startsWith('url(');

/** The colours an SVG is drawn in: its own and its shapes' fill and stroke, as the browser paints them. */
export function svgPaints(svg:SVGSVGElement){
 const paints:{node:SVGElement;fill:boolean;stroke:boolean}[]=[];
 for(const node of [svg,...svg.querySelectorAll<SVGElement>(SHAPES)].slice(0,40)){
  const css=getComputedStyle(node),fill=!unpainted(css.fill),stroke=!unpainted(css.stroke)&&css.strokeWidth!=='0px'&&css.strokeWidth!=='0';
  if(fill||stroke)paints.push({node,fill,stroke});
 }
 return paints;
}

/** Icon colours per element: each SVG or small image goes to its nearest ancestor in `hosts`. */
export function iconStyles(root:ParentNode,hosts:Set<HTMLElement>){
 const found=new Map<HTMLElement,{colors:Set<string>;image:boolean}>();
 const hostOf=(node:Element)=>{let parent=node.parentElement;while(parent&&!hosts.has(parent))parent=parent.parentElement;return parent;};
 for(const svg of [...root.querySelectorAll<SVGSVGElement>('svg')].slice(0,200)){
  if(svg.closest('[data-dx-ignore]')||svg.parentElement?.closest('svg'))continue;
  const host=hostOf(svg);if(!host)continue;
  const entry=found.get(host)||{colors:new Set<string>(),image:false};
  for(const paint of svgPaints(svg)){const css=getComputedStyle(paint.node);if(paint.fill)entry.colors.add(css.fill);if(paint.stroke)entry.colors.add(css.stroke);}
  if(entry.colors.size)found.set(host,entry);
 }
 for(const img of [...root.querySelectorAll<HTMLImageElement>('img')].slice(0,200)){
  const box=img.getBoundingClientRect();if(!box.width||box.width>96||box.height>96||img.closest('[data-dx-ignore]'))continue;
  const host=hostOf(img)||(hosts.has(img)?img:null);if(!host)continue;
  const entry=found.get(host)||{colors:new Set<string>(),image:false};entry.image=true;found.set(host,entry);
 }
 const styles=new Map<HTMLElement,Record<string,string>>();
 for(const [host,entry] of found)styles.set(host,{...(entry.colors.size?{'icon-color':[...entry.colors].slice(0,3).join(', ').slice(0,300)}:{}),...(entry.image?{'icon-image':'true'}:{})});
 return styles;
}

/** Recolour every painted part of the SVG icons inside `target`, keeping unpainted parts (holes, outlines) unpainted. */
export function paintIcons(target:HTMLElement,color:string){
 const changes:{node:HTMLElement;key:string;before:string;priority:string;after:string}[]=[];
 for(const svg of target.matches('svg')?[target as unknown as SVGSVGElement]:[...target.querySelectorAll<SVGSVGElement>('svg')].filter(svg=>!svg.closest('[data-dx-ignore]'))){
  for(const paint of svgPaints(svg)){
   const node=paint.node as unknown as HTMLElement;
   for(const key of [...(paint.fill?['fill']:[]),...(paint.stroke?['stroke']:[])]){
    const before=node.style.getPropertyValue(key),priority=node.style.getPropertyPriority(key);node.style.setProperty(key,color,'important');
    changes.push({node,key,before,priority,after:node.style.getPropertyValue(key)});
   }
  }
 }
 return changes;
}
