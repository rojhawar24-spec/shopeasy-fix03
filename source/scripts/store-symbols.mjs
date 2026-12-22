// ShopEasy UI symbols, drawn from geometric primitives in this source.
// Run with --write to regenerate the complete public/assets directory's icons.
import { writeFileSync } from 'node:fs';

const svg=(name,body,box='0 0 160 200')=>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" role="img">
  <title>${name}</title>
  ${body}
</svg>\n`;

const bag='<path d="M37 99Q37 43 80 43T123 99V153Q123 164 112 164H48Q37 164 37 153Z"/><path d="M67 43V31H93V43M49 85Q80 66 111 85M54 111H106V145H54ZM55 122H105M91 123V130"/>';
const lamp='<path d="M38 160H123M78 159L112 104 70 63M49 91L91 49Q57 27 43 45T49 91ZM60 81Q73 93 81 81T79 61"/><circle cx="112" cy="104" r="6"/>';
const bottle='<path d="M64 30H96V49H64ZM67 50V64L52 81V155Q52 167 64 167H96Q108 167 108 155V81L93 64V50M52 91H108M52 143H108M75 31V39M85 31V39"/><path d="M80 104Q62 128 80 130Q98 128 80 104Z"/>';
const cable='<path d="M44 70V132C44 168 115 168 115 132V114C115 77 63 77 63 114V121C63 141 95 141 95 121V68M33 48H55V69H33ZM39 48V33H49V48M85 47H105V68H85ZM90 47V37H100V47"/>';
const parcel='<path d="M30 74L80 49 130 74 80 100ZM30 74V128L80 154 130 128V74M80 100V154M54 62L104 87V105"/>';
const category='<rect x="34" y="54" height="36" width="36" rx="8"/><circle cx="108" cy="72" r="18"/><path d="M52 106L72 144H32Z"/><rect x="90" y="108" height="36" width="36" rx="18"/>';
const story='<rect x="39" y="34" width="82" height="132" rx="23"/><path d="M69 82L95 100 69 118ZM59 51H81M90 51H101"/>';
const tile=(name,shape,color='#e7eee9',ink='#30584e')=>svg(name,`<rect width="160" height="200" fill="${color}"/>
  <g stroke="${ink}" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round">${shape}</g>`);
const stamp=svg('ShopEasy',`<rect width="72" height="72" rx="21" fill="#18483b"/>
  <path d="M23 27V23A13 13 0 0 1 49 23V27" stroke="#a9dac0" stroke-width="5" fill="none"/>
  <path d="M51 29H29A7 7 0 0 0 29 43H43A7 7 0 0 1 43 57H20" fill="none" stroke="#fffdf3" stroke-width="7" stroke-linecap="round"/>`,'0 0 72 72');
export const symbols={
  'logo.svg':stamp,
  'product-placeholder.svg':tile('Product',parcel),
  'category-placeholder.svg':tile('Category',category),
  'story.svg':tile('Story',story,'#143e35','#c2e9cd'),
  'hero-studio.svg':tile('Collection preview',bag,'#21493e','#efdab4')
};
const samples=[
  ['backpack',bag,'#e1ece3','#225144'],['lamp',lamp,'#fff0d4','#844525'],
  ['bottle',bottle,'#dfeaf1','#2c4965'],['cable',cable,'#efe5f5','#5f4168']
];
for(const [index,[name,d,bg,fg]] of samples.entries()){
  symbols['preview-'+name+'.svg']=symbols['product-'+(index+1)+'.svg']=tile('Sample '+name,d,bg,fg);
}
if(import.meta.main && process.argv.includes('--write')){
  for(const [file,source] of Object.entries(symbols))writeFileSync(new URL('../public/assets/'+file,import.meta.url),source);
}
