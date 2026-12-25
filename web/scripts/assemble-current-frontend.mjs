import fs from 'node:fs';
import { GoldDetails } from './gold-details.mjs';
import path from 'node:path';
import { createHash } from 'node:crypto';

// Inlined into the recovered fishing panel. Keep the separate source rows
// for the tooltip, apply the event group once to the regular subtotal, and
// multiply each independent system zone (including arcane_aquarium) separately.
function fishingBuffPreview(rows, stats) {
  const independentSources = new Set([
    'special_bait',
    'tide_compass',
    'fishpedia_bonds',
    'fish_migration',
    'void_rift',
    'void_fishpedia',
    'arcane_aquarium',
    'variant_fishpedia',
  ]);
  const groups = (key) => {
    let regular = 0, event = 0;
    const indep = Object.create(null);
    for (const row of rows) {
      if (row.buffType !== key) continue;
      if (independentSources.has(row.source)) {
        indep[row.source] = (indep[row.source] || 0) + row.bonusBasisPoints;
        continue;
      }
      if (row.source === 'admin_event' || row.source === 'reincarnation_catch_up') {
        event += row.bonusBasisPoints;
      } else {
        regular += row.bonusBasisPoints;
      }
    }
    return [regular, event, indep];
  };
  const rate = key => {
    const [regular, event, indep] = groups(key);
    let mult = (1 + regular / 10000) * (1 + event / 10000);
    for (const bp of Object.values(indep)) {
      mult *= 1 + bp / 10000;
    }
    return Math.round((mult - 1) * 10000);
  };
  const effective = { ...stats };
  for (const key of ['strength', 'intelligence', 'luck', 'endurance']) {
    const [regular, event] = groups(key);
    if (regular || event) effective[key] = Math.floor(Math.max(0, stats[key]) *
      (10000 + Math.max(0, regular)) * (10000 + event) / 100000000);
  }
  return { stats: effective, xp: rate('experience') };
}

const playerRelease = JSON.parse(fs.readFileSync(new URL('./player-release.json', import.meta.url), 'utf8'));
const root = process.cwd();
const recovered = path.join(root, 'recovered');
const dist = path.join(root, 'dist');
let index = fs.readFileSync(path.join(recovered, 'index.html'), 'utf8');
index = index.replaceAll('https://static.reelax.cn', '');
index = index.replace(/<link rel="canonical"[^>]*>/i, '');
if (!index.includes('/site-config.js')) index = index.replace('</body>', '  <script src="/site-config.js?v=20261215-1"></script>\n</body>');
// Standalone player builds also need the exploration artwork.
for (const subdir of ['illustrations/explore', 'sea-spirits']) {
  fs.cpSync(path.join(root, 'public', subdir), path.join(dist, subdir), { recursive: true });
}
fs.mkdirSync(path.join(dist, 'fish'), { recursive: true });
for (const file of fs.readdirSync(path.join(root, 'public', 'fish'))) {
  if (/^rift_\d{3}\.webp$/.test(file)) {
    fs.copyFileSync(path.join(root, 'public', 'fish', file), path.join(dist, 'fish', file));
  }
}
function featureAsset(file) {
  const data = fs.readFileSync(path.join(root, 'public', file));
  fs.writeFileSync(path.join(dist, file), data);
  const hash = createHash('sha256').update(data).digest('hex').slice(0, 12);
  return `/${file}?v=${hash}`;
}
index = index.replace('</body>', `  <script src="${featureAsset('sidebar-features.js')}"></script>\n</body>`);
if (!index.includes('/golden-tide.css')) index = index.replace('</head>', '  <link rel="stylesheet" href="/golden-tide.css?v=20261222-6" />\n</head>');
if (!index.includes('/golden-tide.js')) index = index.replace('</body>', '  <script src="/golden-tide.js?v=20261222-6"></script>\n</body>');
if (!index.includes('/crystal-exchange.js')) index = index.replace('</body>', '  <script src="/crystal-exchange.js?v=20261214-1"></script>\n</body>');
if (!index.includes('/trophy-fish.js')) index = index.replace('</body>', '  <script src="/trophy-fish.js?v=20261219-1"></script>\n</body>');
if (!index.includes('/bait-workshop.js')) index = index.replace('</body>', '  <script src="/bait-workshop.js?v=20261219-1"></script>\n</body>');
if (!index.includes('/custom-avatar.js')) index = index.replace('</body>', '  <script src="/custom-avatar.js?v=20261222-3"></script>\n</body>');
for (const file of ['tide-ecology.js', 'void-rift.js', 'phantom-tide.js', 'arcane-aquarium.js', 'lottery-popup.js']) {
  index = index.replace('</body>', `  <script src="${featureAsset(file)}"></script>\n</body>`);
}
if (!index.includes('/christmas-event.js')) index = index.replace('</body>', '  <script src="/christmas-event.js?v=20261223-3"></script>\n</body>');
for (const file of ['phantom-tide.css', 'arcane-aquarium.css', 'explore.css', 'lottery-popup.css']) {
  index = index.replace('</head>', `  <link rel="stylesheet" href="${featureAsset(file)}" />\n</head>`);
}
// Keep the player theme after the recovered bundle and event styles.
const theme = fs.readFileSync(path.join(root, 'public', 'player-ui.css'));
const version = createHash('sha256').update(theme).digest('hex').slice(0, 12);
fs.writeFileSync(path.join(dist, 'player-ui.css'), theme);
index = index.replace('</head>', `    <link rel="stylesheet" href="/player-ui.css?v=${version}" />\n</head>`);
const winter = path.join(root, 'public', 'winter');
fs.cpSync(winter, path.join(dist, 'winter'), { recursive: true });
const winterVersion = createHash('sha256').update(fs.readFileSync(path.join(winter, 'festival.css'))).digest('hex').slice(0, 12);
index = index.replace('</head>', `    <link rel="stylesheet" href="/winter/festival.css?v=${winterVersion}" />\n</head>`);

fs.writeFileSync(path.join(dist, 'frontend-version.json'), JSON.stringify({ version: playerRelease.version }));
fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
for (const file of fs.readdirSync(path.join(recovered, 'assets'))) {
  const source = path.join(recovered, 'assets', file);
  if (/\.(?:js|css)$/i.test(file)) {
    const content = fs.readFileSync(source, 'utf8')
      .replaceAll('https://static.reelax.cn', '')
      .replaceAll('https://main.api.reelax.cn', '')
      .replaceAll('https://sync.api.reelax.cn', '')
      .replace(
        'In=d.data.activeBuffs.filter(pe=>pe.buffType==="experience"),cs=d.data.activeBuffs.filter(pe=>pe.buffType==="gold"),ln=d.data.activeBuffs.filter(pe=>pe.buffType==="strength"||pe.buffType==="luck"),zn=In.reduce((pe,Ve)=>pe+Ve.bonusBasisPoints,0),Si=cs.reduce((pe,Ve)=>pe+Ve.bonusBasisPoints,0),dr=ln.filter(pe=>pe.buffType==="strength").reduce((pe,Ve)=>pe+Ve.bonusBasisPoints,0),ur=ln.filter(pe=>pe.buffType==="luck").reduce((pe,Ve)=>pe+Ve.bonusBasisPoints,0)',
        () => `buffPreview=(${fishingBuffPreview.toString()})(d.data.activeBuffs,Rt?z.stats:o.stats.total),zn=buffPreview.xp,goldInfo=d.data.goldPreview,dr=0,ur=0`,
      )
      .replace('Ae=Rt?z.stats:ct?J:o.stats.total,Oe=', 'Ae=buffPreview.stats,Oe=')
      .replace('children:"活动加成"}),g.data.globalBuffs.activeAdminBuffs', 'children:"全服与活动加成"}),g.data.globalBuffs.activeAdminBuffs')
      .replace('onSuccess:p=>Aw(o,p)', 'onSuccess:p=>{Aw(o,p);window.setTimeout(r,350)}')
      .replace(
        'e.jsx("dt",{children:M.day.isCarriedOver?"跨日进度":"北京时间 10:00"}),e.jsx("dd",{children:M.day.isCarriedOver?"继续当前轮次":"未完成时保留进度"})',
        'e.jsx("dt",{children:M.day.isCarriedOver?"跨日进度":`每日 ${M.schedule?.round1Time||"09:00"} / ${M.schedule?.round2Time||"14:00"}`}),e.jsx("dd",{children:M.day.isCarriedOver?"继续当前轮次":`${M.schedule?.round1FillTime||"09:50"} / ${M.schedule?.round2FillTime||"14:50"} 人机补齐`})',
      )
      .replace(
        '"，将在下一个北京时间 10:00 开启新一期。"',
        '`，将在次日北京时间 ${M.schedule?.round1Time||"09:00"} 开启新一期。`',
      )
      .replace(
        'e.jsxs("h3",{children:["已开启 ",b.quantityOpened.toLocaleString("zh-CN")," 个礼盒"]}),e.jsx("p",{children:"奖励已经存入你的账户。"}),e.jsxs("dl",{children:[e.jsxs("div",{children:[e.jsx("dt",{children:"获得遗物"}),e.jsx("dd",{children:b.rewards.relics.toLocaleString("zh-CN")})]}),e.jsxs("div",{children:[e.jsx("dt",{children:"获得奥秘碎片"}),e.jsx("dd",{children:b.rewards.fragments.toLocaleString("zh-CN")})]})]})',
        't.itemId==="arcane_guidance"?e.jsxs(e.Fragment,{children:[e.jsxs("h3",{children:["已激活 ",b.quantityOpened.toLocaleString("zh-CN")," 层奥秘指引"]}),e.jsx("p",{children:"接下来的抛竿将必定钓得当前地图的奥秘鱼（不重置原有保底）。"}),e.jsxs("dl",{children:[e.jsxs("div",{children:[e.jsx("dt",{children:"本次激活"}),e.jsxs("dd",{children:[b.quantityOpened.toLocaleString("zh-CN")," 层"]})]}),e.jsxs("div",{children:[e.jsx("dt",{children:"当前生效层数"}),e.jsxs("dd",{children:[(b.activeCharges??b.quantityOpened).toLocaleString("zh-CN")," 层"]})]})]})]}):t.itemId==="event_red_packet"?e.jsxs(e.Fragment,{children:[e.jsxs("h3",{children:["已开启 ",b.quantityOpened.toLocaleString("zh-CN")," 个活动红包"]}),e.jsx("p",{children:"奖励已存入你的账户与背包（开出的鱼不计入图鉴钓获）。"}),e.jsxs("dl",{children:[b.rewards.gold>0?e.jsxs("div",{children:[e.jsx("dt",{children:"获得金币"}),e.jsx("dd",{children:b.rewards.gold.toLocaleString("zh-CN")})]}):null,b.rewards.relics>0?e.jsxs("div",{children:[e.jsx("dt",{children:"获得遗物"}),e.jsx("dd",{children:b.rewards.relics.toLocaleString("zh-CN")})]}):null,b.rewards.fragments>0?e.jsxs("div",{children:[e.jsx("dt",{children:"获得奥秘碎片"}),e.jsx("dd",{children:b.rewards.fragments.toLocaleString("zh-CN")})]}):null,...(b.rewards.items||[]).map(it=>e.jsxs("div",{children:[e.jsx("dt",{children:"获得道具"}),e.jsxs("dd",{children:[it.name," ×",Number(it.quantity).toLocaleString("zh-CN")]})]},`rp-i-${it.itemId}`)),...(b.rewards.chests||[]).map(ch=>e.jsxs("div",{children:[e.jsx("dt",{children:"获得宝箱"}),e.jsxs("dd",{children:[ch.name," ×",Number(ch.quantity).toLocaleString("zh-CN")]})]},`rp-c-${ch.chestId}`)),...(b.rewards.fish||[]).map(f=>{const rl={arcane:"奥秘",exotic:"奇异",mythic:"神话",legendary:"传说",epic:"史诗",rare:"稀有",fine:"精良",uncommon:"优秀",common:"普通"}[f.rarity]||f.rarity;return e.jsxs("div",{children:[e.jsxs("dt",{children:["获得鱼类（",rl,"）"]}),e.jsxs("dd",{children:[f.name," ×",Number(f.quantity).toLocaleString("zh-CN")]})]},`rp-f-${f.fishId}`)})]})]}):e.jsxs(e.Fragment,{children:[e.jsxs("h3",{children:["已开启 ",b.quantityOpened.toLocaleString("zh-CN")," 个礼盒"]}),e.jsx("p",{children:"奖励已经存入你的账户。"}),e.jsxs("dl",{children:[e.jsxs("div",{children:[e.jsx("dt",{children:"获得遗物"}),e.jsx("dd",{children:b.rewards.relics.toLocaleString("zh-CN")})]}),e.jsxs("div",{children:[e.jsx("dt",{children:"获得奥秘碎片"}),e.jsx("dd",{children:b.rewards.fragments.toLocaleString("zh-CN")})]})]})]})',
      )
      .replace(
        '{id:"relic_fragment_gift_box",name:"遗物碎片礼盒",description:"开启后固定获得 800 遗物和 80 奥秘碎片。",definitionVersion:"v2",imagePath:"/items/relic-fragment-gift-box.webp",marketSellerFeeBasisPoints:1800,openReward:{relics:800,fragments:80},category:"consumable"}',
        '{id:"relic_fragment_gift_box",name:"遗物碎片礼盒",description:"开启后固定获得 800 遗物和 80 奥秘碎片。",definitionVersion:"v2",imagePath:"/items/relic-fragment-gift-box.webp",marketSellerFeeBasisPoints:1800,openReward:{relics:800,fragments:80},category:"consumable"},{id:"arcane_guidance",name:"奥秘指引",description:"使用后获得 1 层「奥秘指引」，使下一杆必定钓得当前地图的奥秘鱼 1 条（可叠加层数，不重置原有奥秘保底；奥秘涌流期间抛竿有概率掉落，可在道具市场交易）。",definitionVersion:"v1",imagePath:"/items/arcane-guidance.webp",marketSellerFeeBasisPoints:1800,openReward:{relics:0,fragments:0,guidanceCharges:1},category:"consumable"},{id:"event_red_packet",name:"活动红包",description:"活动期间钓鱼有概率钓得，开启后随机获得金币、遗物、奥秘碎片、任意鱼类或稀有道具（越稀有概率越低，开出的鱼不计入图鉴钓获，可在道具市场交易）。",definitionVersion:"v1",imagePath:"/items/event-red-packet.webp",marketSellerFeeBasisPoints:1800,openReward:{relics:0,fragments:0},category:"consumable"}',
      )
      .replace(
        'ae.openReward?e.jsxs("button",{className:"primary-button",type:"button",disabled:U<1,onClick:()=>D(!0),children:[e.jsx(sn,{"aria-hidden":"true"}),"开启礼盒"]})',
        'ae.openReward?e.jsxs("button",{className:"primary-button",type:"button",disabled:U<1,onClick:()=>D(!0),children:[e.jsx(sn,{"aria-hidden":"true"}),ae.itemId==="arcane_guidance"?"使用道具":ae.itemId==="event_red_packet"?"开启红包":"开启礼盒"]})',
      )
      .replace(
        'e.jsx("span",{children:o?"固定开启内容":"培养材料"}),o?null:e.jsx("p",{children:l.description}),o?e.jsxs("div",{className:"inventory-item-yield","aria-label":`每个获得 ${o.relics.toLocaleString("zh-CN")} 遗物和 ${o.fragments.toLocaleString("zh-CN")} 奥秘碎片`,children:[e.jsxs("div",{children:[e.jsx(Re,{src:"/icons/currency/relic.webp",alt:"","aria-hidden":"true"}),e.jsx("span",{children:"每盒遗物"}),e.jsx("strong",{children:o.relics.toLocaleString("zh-CN")})]}),e.jsxs("div",{children:[e.jsx(Re,{src:"/icons/currency/arcane-fragment.webp",alt:"","aria-hidden":"true"}),e.jsx("span",{children:"每盒奥秘碎片"}),e.jsx("strong",{children:o.fragments.toLocaleString("zh-CN")})]})]}):null',
        'e.jsx("span",{children:l.itemId==="arcane_guidance"?"道具效果":l.itemId==="event_red_packet"?"随机开启内容":o?"固定开启内容":"培养材料"}),(o&&l.itemId!=="arcane_guidance"&&l.itemId!=="event_red_packet")?null:e.jsx("p",{children:l.description}),(o&&l.itemId!=="arcane_guidance"&&l.itemId!=="event_red_packet")?e.jsxs("div",{className:"inventory-item-yield","aria-label":`每个获得 ${o.relics.toLocaleString("zh-CN")} 遗物和 ${o.fragments.toLocaleString("zh-CN")} 奥秘碎片`,children:[e.jsxs("div",{children:[e.jsx(Re,{src:"/icons/currency/relic.webp",alt:"","aria-hidden":"true"}),e.jsx("span",{children:"每盒遗物"}),e.jsx("strong",{children:o.relics.toLocaleString("zh-CN")})]}),e.jsxs("div",{children:[e.jsx(Re,{src:"/icons/currency/arcane-fragment.webp",alt:"","aria-hidden":"true"}),e.jsx("span",{children:"每盒奥秘碎片"}),e.jsx("strong",{children:o.fragments.toLocaleString("zh-CN")})]})]}):null',
      )
      .replace(
        'e.jsx("small",{children:o?"个礼盒":"份材料"})]}),o?e.jsxs("button",{className:"primary-button",type:"button",disabled:l.quantity<1,onClick:()=>i(l),children:[e.jsx(sn,{"aria-hidden":"true"}),"开启礼盒"]})',
        'e.jsx("small",{children:l.itemId==="arcane_guidance"?"张指引":l.itemId==="event_red_packet"?"个红包":o?"个礼盒":"份材料"})]}),o?e.jsxs("button",{className:"primary-button",type:"button",disabled:l.quantity<1,onClick:()=>i(l),children:[e.jsx(sn,{"aria-hidden":"true"}),l.itemId==="arcane_guidance"?"使用道具":l.itemId==="event_red_packet"?"开启红包":"开启礼盒"]})',
      )
      .replace(
        'function _O({notification:t,fishImagePath:n,fishRarityColors:i}){return t.kind==="server_maintenance"?e.jsxs("span",{className:"global-notification-content global-maintenance-content",children:[e.jsx(v7,{"aria-hidden":"true"}),e.jsx("strong",{children:t.title}),e.jsx("span",{children:t.message})]}):t.kind==="arcane_surge_gift_box"?e.jsxs("span",{className:"global-notification-content global-gift-box-content",children:[e.jsx(mt,{identity:t.identity,showAvatar:!1,layout:"horizontal",link:!1}),e.jsx("span",{className:"global-notification-gift-source",children:"在奥秘涌流中"}),e.jsx("span",{children:"获得了"}),e.jsx(Zr,{"aria-hidden":"true"}),e.jsx("strong",{children:t.item.name}),t.quantity>1?e.jsxs("b",{children:["×",t.quantity.toLocaleString("zh-CN")]}):null]}):e.jsxs("span",{className:"global-notification-content",children:[e.jsx(mt,{identity:t.identity,showAvatar:!1,layout:"horizontal",link:!1}),e.jsxs("span",{className:"global-notification-biome",children:["在「",fy(t.fish.biomeId)??t.fish.biomeName,"」"]}),e.jsx("span",{children:"捕获了"}),e.jsx(an,{rarity:t.fish.rarity}),e.jsx(e5,{name:t.fish.name,imagePath:n,isFocusable:!1,rarityColors:i}),t.quantity>1?e.jsxs("b",{children:["×",t.quantity.toLocaleString("zh-CN")]}):null]})}',
        'function _O({notification:t,fishImagePath:n,fishRarityColors:i}){if(t.kind==="server_maintenance")return e.jsxs("span",{className:"global-notification-content global-maintenance-content",children:[e.jsx(v7,{"aria-hidden":"true"}),e.jsx("strong",{children:t.title}),e.jsx("span",{children:t.message})]});if(t.fish){const src=t.kind==="rare_catch"?(fy(t.fish.biomeId)??t.fish.biomeName):(t.sourceLabel||fy(t.fish.biomeId)||t.fish.biomeName),act=t.actionLabel||"捕获了",nm=t.displayName||t.fish.name,img=n||t.displayImagePath||t.fish.imagePath;return e.jsxs("span",{className:"global-notification-content",children:[e.jsx(mt,{identity:t.identity,showAvatar:!1,layout:"horizontal",link:!1}),e.jsxs("span",{className:"global-notification-biome",children:["在「",src,"」"]}),e.jsx("span",{children:act}),e.jsx(an,{rarity:t.fish.rarity}),e.jsx(e5,{name:nm,imagePath:img,isFocusable:!1,rarityColors:i}),t.detailText?e.jsxs("span",{className:"global-notification-biome",children:["(",t.detailText,")"]}):null,t.quantity>1?e.jsxs("b",{children:["×",t.quantity.toLocaleString("zh-CN")]}):null]})}const src=t.sourceLabel||"奥秘涌流",act=t.actionLabel||"获得了",nm=t.displayName||t.item?.name||"珍稀奖励",img=t.displayImagePath||t.item?.imagePath;return e.jsxs("span",{className:"global-notification-content global-gift-box-content",children:[e.jsx(mt,{identity:t.identity,showAvatar:!1,layout:"horizontal",link:!1}),e.jsxs("span",{className:"global-notification-gift-source",children:["在「",src,"」"]}),e.jsx("span",{children:act}),img?e.jsx(Re,{src:img,alt:"","aria-hidden":"true",style:{width:18,height:18,objectFit:"contain",flex:"0 0 18px"}}):e.jsx(Zr,{"aria-hidden":"true"}),e.jsx("strong",{children:nm}),t.detailText?e.jsxs("span",{className:"global-notification-gift-source",children:["· ",t.detailText]}):null,t.quantity>1?e.jsxs("b",{children:["×",t.quantity.toLocaleString("zh-CN")]}):null]})}',
      )
      .replace(
        'const P2=[{id:"arcane",label:"奥秘",emptyMessage:"还没有奥秘鱼获记录"},{id:"exotic",label:"奇异",emptyMessage:"还没有奇异鱼获记录"},{id:"gift_box",label:"遗物碎片宝箱",emptyMessage:"还没有遗物碎片礼盒记录"}];',
        'const P2=[{id:"all",label:"全部",emptyMessage:"还没有全服播报记录"},{id:"arcane",label:"奥秘",emptyMessage:"还没有奥秘鱼获记录"},{id:"exotic",label:"奇异",emptyMessage:"还没有奇异鱼获记录"},{id:"variant_spirit",label:"异色·海灵",emptyMessage:"还没有异色鱼或闪光海灵记录"},{id:"trophy_rift",label:"巨物·裂隙",emptyMessage:"还没有传奇巨物、世界纪录或虚空真神记录"},{id:"rare_items",label:"礼盒·指引",emptyMessage:"还没有礼盒、奥秘指引或宝箱掉落记录"},{id:"events",label:"活动·庆典",emptyMessage:"还没有活动大奖或庆典祝福记录"}];',
      )
      .replace(
        'function SO({onClose:t}){const[n,i]=x.useState("arcane"),',
        'function SO({onClose:t}){const[n,i]=x.useState("all"),',
      )
      .replace(
        'e.jsxs("div",{children:[e.jsx("span",{children:"奥秘 · 奇异 · 礼盒"}),e.jsx("h2",{id:"global-notification-history-title",children:"珍稀钓获记录"})]})',
        'e.jsxs("div",{children:[e.jsx("span",{children:"奥秘 · 奇异 · 异色 · 海灵 · 裂隙 · 礼盒 · 活动"}),e.jsx("h2",{id:"global-notification-history-title",children:"全服出货记录"})]})',
      )
      .replace(
        'n==="gift_box"?e.jsx(Zr,{"aria-hidden":"true"}):e.jsx(xn,{"aria-hidden":"true"})',
        '(n==="rare_items"||n==="events"||n==="gift_box"||n==="arcane_guidance")?e.jsx(Zr,{"aria-hidden":"true"}):e.jsx(xn,{"aria-hidden":"true"})',
      )
      .replace(
        'if(g.kind==="arcane_surge_gift_box")return e.jsxs("article",{className:"global-notification-history-item","data-kind":"arcane_surge_gift_box",style:xt(["var(--brass)"]),children:[e.jsxs("time",{dateTime:g.caughtAt,children:[e.jsx(Ns,{"aria-hidden":"true"}),e.jsx("span",{className:"global-notification-history-date",children:b.date}),e.jsx("span",{children:b.time})]}),e.jsxs("div",{className:"global-notification-history-catch global-notification-history-gift-box",children:[e.jsx(mt,{identity:g.identity,showAvatar:!1,showTitle:!1,layout:"horizontal",onNavigate:t}),e.jsx("span",{children:"获得"}),e.jsx(Re,{src:g.item.imagePath,alt:"","aria-hidden":"true"}),e.jsx("strong",{children:g.item.name}),g.quantity>1?e.jsxs("b",{children:["×",g.quantity.toLocaleString("zh-CN")]}):null]}),e.jsxs("span",{className:"global-notification-history-biome global-notification-history-source",children:[e.jsx(Ge,{"aria-hidden":"true"}),"奥秘涌流"]})]},g.id);const v=m.get(g.fish.id),S=h.data?.rarities.find(j=>j.id===g.fish.rarity),_=fy(g.fish.biomeId);return e.jsxs("article",{className:"global-notification-history-item","data-rarity":g.fish.rarity,style:xt(S?.colors),children:[e.jsxs("time",{dateTime:g.caughtAt,children:[e.jsx(Ns,{"aria-hidden":"true"}),e.jsx("span",{className:"global-notification-history-date",children:b.date}),e.jsx("span",{children:b.time})]}),e.jsxs("div",{className:"global-notification-history-catch",children:[e.jsx(mt,{identity:g.identity,showAvatar:!1,showTitle:!1,layout:"horizontal",onNavigate:t}),e.jsx("span",{children:"钓起"}),e.jsx(an,{rarity:g.fish.rarity}),e.jsx(e5,{name:g.fish.name,imagePath:v?.imagePath,isFocusable:!0,rarityColors:S?.colors}),g.quantity>1?e.jsxs("b",{children:["×",g.quantity.toLocaleString("zh-CN")]}):null]}),e.jsxs("span",{className:"global-notification-history-biome","data-has-code":_?"true":void 0,children:[e.jsx(Ac,{"aria-hidden":"true"}),_?e.jsx("span",{children:_}):null,e.jsx("span",{className:"global-notification-history-biome-name",children:g.fish.biomeName})]})]},g.id)',
        'if(!g.fish){const cols=g.accentColors?.length?g.accentColors:["var(--brass)"],img=g.displayImagePath||g.item?.imagePath,nm=g.displayName||g.item?.name||"珍稀奖励",act=g.actionLabel||"获得",src=g.sourceLabel||"奥秘涌流";return e.jsxs("article",{className:"global-notification-history-item","data-kind":"arcane_surge_gift_box",style:xt(cols),children:[e.jsxs("time",{dateTime:g.caughtAt,children:[e.jsx(Ns,{"aria-hidden":"true"}),e.jsx("span",{className:"global-notification-history-date",children:b.date}),e.jsx("span",{children:b.time})]}),e.jsxs("div",{className:"global-notification-history-catch global-notification-history-gift-box",children:[e.jsx(mt,{identity:g.identity,showAvatar:!1,showTitle:!1,layout:"horizontal",onNavigate:t}),e.jsx("span",{children:act}),img?e.jsx(Re,{src:img,alt:"","aria-hidden":"true"}):e.jsx(Zr,{"aria-hidden":"true"}),e.jsx("strong",{children:nm}),g.detailText?e.jsxs("span",{className:"global-notification-history-detail",children:["· ",g.detailText]}):null,g.quantity>1?e.jsxs("b",{children:["×",g.quantity.toLocaleString("zh-CN")]}):null]}),e.jsxs("span",{className:"global-notification-history-biome global-notification-history-source",children:[e.jsx(Ge,{"aria-hidden":"true"}),src]})]},g.id)}const v=m.get(g.fish.id),S=h.data?.rarities.find(j=>j.id===g.fish.rarity),cols=g.accentColors?.length?g.accentColors:S?.colors,img=g.displayImagePath||g.fish.imagePath||v?.imagePath,isBiome=g.kind==="rare_catch"||g.kind==="phantom_variant_catch"||g.kind==="trophy_legendary"||g.kind==="trophy_world_record",_=isBiome?fy(g.fish.biomeId):null,rightSrc=isBiome?g.fish.biomeName:(g.sourceLabel||g.fish.biomeName);return e.jsxs("article",{className:"global-notification-history-item","data-rarity":g.fish.rarity,style:xt(cols),children:[e.jsxs("time",{dateTime:g.caughtAt,children:[e.jsx(Ns,{"aria-hidden":"true"}),e.jsx("span",{className:"global-notification-history-date",children:b.date}),e.jsx("span",{children:b.time})]}),e.jsxs("div",{className:"global-notification-history-catch",children:[e.jsx(mt,{identity:g.identity,showAvatar:!1,showTitle:!1,layout:"horizontal",onNavigate:t}),e.jsx("span",{children:g.actionLabel||"钓起"}),e.jsx(an,{rarity:g.fish.rarity}),e.jsx(e5,{name:g.displayName||g.fish.name,imagePath:img,isFocusable:!0,rarityColors:cols}),g.detailText?e.jsxs("span",{className:"global-notification-history-detail",children:["(",g.detailText,")"]}):null,g.quantity>1?e.jsxs("b",{children:["×",g.quantity.toLocaleString("zh-CN")]}):null]}),e.jsxs("span",{className:"global-notification-history-biome","data-has-code":_?"true":void 0,children:[e.jsx(isBiome?Ac:Ge,{"aria-hidden":"true"}),_?e.jsx("span",{children:_}):null,e.jsx("span",{className:"global-notification-history-biome-name",children:rightSrc})]})]},g.id)',
      )
      .replace(
        'const p=h?.kind==="rare_catch"?n.data?.rarities.find(v=>v.id===h.fish.rarity):void 0,g=h?.kind==="rare_catch"?n.data?.fish.find(v=>v.id===h.fish.id):void 0,b=h?{...xt(h.kind==="arcane_surge_gift_box"?["var(--brass)"]:p?.colors),...jO(h,t.data?.serverTime)}:void 0;return e.jsxs(e.Fragment,{children:[e.jsxs("section",{className:"global-notification-bar","data-active":h?"true":"false","data-kind":h?.kind,"data-rarity":h?.kind==="rare_catch"?h.fish.rarity:void 0,style:b,"aria-label":"全服播报","aria-live":"polite",children:[e.jsxs("button",{className:"global-notification-channel",type:"button",title:"查看珍稀钓获记录",onClick:()=>o(!0),children:[e.jsx(Bk,{"aria-hidden":"true"}),e.jsx("b",{children:"全服播报"})]}),h?e.jsx("button",{className:"global-notification-message-button",type:"button",onClick:()=>o(!0),children:e.jsx(_O,{notification:h,fishImagePath:g?.imagePath,fishRarityColors:p?.colors})},h.id):',
        'const p=h?.fish?n.data?.rarities.find(v=>v.id===h.fish.rarity):void 0,g=h?.fish?n.data?.fish.find(v=>v.id===h.fish.id):void 0,nc=h?.accentColors?.length?h.accentColors:(h?.fish?p?.colors:["var(--brass)"]),b=h?{...xt(nc),...jO(h,t.data?.serverTime)}:void 0;return e.jsxs(e.Fragment,{children:[e.jsxs("section",{className:"global-notification-bar","data-active":h?"true":"false","data-kind":h?.fish?"rare_catch":(h?.kind==="server_maintenance"?"server_maintenance":"arcane_surge_gift_box"),"data-rarity":h?.fish?h.fish.rarity:void 0,style:b,"aria-label":"全服播报","aria-live":"polite",children:[e.jsxs("button",{className:"global-notification-channel",type:"button",title:"查看全服出货记录",onClick:()=>o(!0),children:[e.jsx(Bk,{"aria-hidden":"true"}),e.jsx("b",{children:"全服播报"})]}),h?e.jsx("button",{className:"global-notification-message-button",type:"button",onClick:()=>o(!0),children:e.jsx(_O,{notification:h,fishImagePath:h.displayImagePath||h.fish?.imagePath||g?.imagePath,fishRarityColors:nc})},h.id):',
      )
      .replace(
        'v>0?e.jsxs("span",{children:["获得遗物碎片礼盒 ×",v.toLocaleString("zh-CN"),"，礼盒已放入道具背包"]}):null',
        'v>0?Object.entries(b.reduce((R,A)=>{const q=Number(A.rewards?.itemQuantity??0);if(q>0){const nm=A.rewards?.itemName||"遗物碎片礼盒";R[nm]=(R[nm]||0)+q}return R},{})).map(([nm,q])=>e.jsxs("span",{children:["获得",nm," ×",Number(q).toLocaleString("zh-CN"),"，已放入道具背包"]},nm)):null',
      )
      .replace(
        'p&&h!==null?e.jsxs("dl",{className:"item-open-preview",children:[e.jsxs("div",{children:[e.jsx("dt",{children:"预计获得遗物"}),e.jsx("dd",{children:(p.relics*h).toLocaleString("zh-CN")})]}),e.jsxs("div",{children:[e.jsx("dt",{children:"预计获得奥秘碎片"}),e.jsx("dd",{children:(p.fragments*h).toLocaleString("zh-CN")})]})]}):null',
        'p&&h!==null?(t.itemId==="arcane_guidance"?e.jsxs("dl",{className:"item-open-preview",children:[e.jsxs("div",{children:[e.jsx("dt",{children:"预计激活奥秘指引"}),e.jsxs("dd",{children:[h.toLocaleString("zh-CN")," 层"]})]}),e.jsxs("div",{children:[e.jsx("dt",{children:"生效规则"}),e.jsx("dd",{children:"后续抛竿必出当前地图奥秘鱼，不重置原保底"})]})]}):t.itemId==="event_red_packet"?e.jsxs("dl",{className:"item-open-preview",children:[e.jsxs("div",{children:[e.jsx("dt",{children:"开启数量"}),e.jsxs("dd",{children:[h.toLocaleString("zh-CN")," 个活动红包"]})]}),e.jsxs("div",{children:[e.jsx("dt",{children:"随机奖励池"}),e.jsx("dd",{children:"金币 / 遗物 / 奥秘碎片 / 任意鱼类 / 稀有道具（越稀有概率越低，开出的鱼不计入图鉴钓获）"})]})]}):e.jsxs("dl",{className:"item-open-preview",children:[e.jsxs("div",{children:[e.jsx("dt",{children:"预计获得遗物"}),e.jsx("dd",{children:(p.relics*h).toLocaleString("zh-CN")})]}),e.jsxs("div",{children:[e.jsx("dt",{children:"预计获得奥秘碎片"}),e.jsx("dd",{children:(p.fragments*h).toLocaleString("zh-CN")})]})]})):null',
      )
      .replace(
        '_t=V=>{if(!P||!H.data)return;const O=_5(H.data.orderBook.sellLevels,V,h.data.player.gold,d.data.maxFishOrderQuantity);qt("buy",O,V)}',
        '_t=V=>{if(!P||!H.data)return;qt("buy",1,V)}',
      )
      .replace(
        'R=_.isPending||j.player.gold<T_||b&&!j.player.canUseExoticSingle,A=_.isPending||j.player.gold<T_*10||b&&!j.player.canUseExoticTen;',
        'R=_.isPending||j.player.gold<Math.max(0,1-(j.player.freeDrawChances||0))*T_||b&&!j.player.canUseExoticSingle,A=_.isPending||j.player.gold<Math.max(0,10-(j.player.freeDrawChances||0))*T_||b&&!j.player.canUseExoticTen;',
      )
      .replace(
        'e.jsxs("button",{className:"secondary-button",type:"button",disabled:R,onClick:()=>_.mutate(1),children:[e.jsx(Mn,{"aria-hidden":"true"}),"投入 1 次"]}),e.jsxs("button",{className:"primary-button",type:"button",disabled:A,onClick:()=>_.mutate(10),children:[e.jsx(Ge,{"aria-hidden":"true"}),"投入 10 次"]})',
        'e.jsxs("button",{className:"secondary-button",type:"button",disabled:R,onClick:()=>_.mutate(1),children:[e.jsx(Mn,{"aria-hidden":"true"}),(j.player.freeDrawChances||0)>=1?"投入 1 次（免金币）":"投入 1 次"]}),e.jsxs("button",{className:"primary-button",type:"button",disabled:A,onClick:()=>_.mutate(10),children:[e.jsx(Ge,{"aria-hidden":"true"}),(j.player.freeDrawChances||0)>=10?"投入 10 次（免金币）":(j.player.freeDrawChances||0)>0?`投入 10 次（抵扣 ${j.player.freeDrawChances} 次）`:"投入 10 次"]})',
      )
      .replace(
        'e.jsxs("dl",{className:"lighthouse-player-ledger",children:[e.jsxs("div",{children:[e.jsx("dt",{children:"金币"}),e.jsx("dd",{children:j.player.gold.toLocaleString("zh-CN")})]}),',
        'e.jsxs("dl",{className:"lighthouse-player-ledger",children:[e.jsxs("div",{children:[e.jsx("dt",{children:"金币"}),e.jsx("dd",{children:j.player.gold.toLocaleString("zh-CN")})]}),e.jsxs("div",{children:[e.jsx("dt",{children:"免费抽奖机会"}),e.jsx("dd",{children:`${(j.player.freeDrawChances||0).toLocaleString("zh-CN")} 次`})]}),',
      )
      .replace(
        'l=[{id:"gear",label:"装备",quantity:t.gear},{id:"chest",label:"金币宝箱",quantity:t.chests},{id:"relic",label:"遗物",quantity:t.relics},{id:"artifact",label:"神器等级",quantity:t.artifactLevels}].filter(d=>d.quantity>0)',
        'l=[{id:"gear",label:"装备",quantity:t.gear},{id:"chest",label:"金币宝箱",quantity:t.chests},{id:"relic",label:"遗物",quantity:t.relics},{id:"artifact",label:"神器等级",quantity:t.artifactLevels},{id:"arcane-guidance",label:"奥秘指引",quantity:Number(t.arcaneGuidances??0)},{id:"red-packet",label:"活动红包",quantity:Number(t.redPackets??0)}].filter(d=>d.quantity>0)',
      )
      .replace(
        '{id:"relic-fragment-gift-box",label:"遗物碎片礼盒",quantity:(t.settlement.bonusItems??[]).filter(v=>v.itemId==="relic_fragment_gift_box").reduce((v,S)=>v+S.quantity,0)}]',
        '{id:"relic-fragment-gift-box",label:"遗物碎片礼盒",quantity:(t.settlement.bonusItems??[]).filter(v=>v.itemId==="relic_fragment_gift_box").reduce((v,S)=>v+S.quantity,0)},{id:"arcane-guidance",label:"奥秘指引",quantity:(t.settlement.bonusItems??[]).filter(v=>v.itemId==="arcane_guidance").reduce((v,S)=>v+S.quantity,0)},{id:"event-red-packet",label:"活动红包",quantity:(t.settlement.bonusItems??[]).filter(v=>v.itemId==="event_red_packet").reduce((v,S)=>v+S.quantity,0)}]',
      )
      .replace(
        'e.jsxs("div",{className:"catch-reward",children:[fe?.kind==="artifact"&&fe.furnaceCarbon?e.jsxs("span",{children:["炉岩碳 +",fe.furnaceCarbon," 份"]}):null,e.jsx("span",{children:N$(fe)}),',
        'e.jsxs("div",{className:"catch-reward",children:[fe?.kind==="artifact"&&fe.furnaceCarbon?e.jsxs("span",{children:["炉岩碳 +",fe.furnaceCarbon," 份"]}):null,e.jsx("span",{children:N$(fe)}),fe?.bonusExtraFishCount>0?e.jsxs("span",{className:"te-extra-fish-badge",children:[fe.bonusExtraFishSource||"生态异象"," 额外 +",fe.bonusExtraFishCount," 条"]}):null,fe?.weightKg?e.jsxs("span",{className:`tf-catch-weight tf-catch-weight--${fe.trophyTier||"normal"}`,children:["重量 ",fe.weightKg," kg",fe.trophyTier&&fe.trophyTier!=="normal"&&fe.trophyTierLabel?`（${fe.trophyTierLabel}）`:""]}):null,fe?.variantCatch?e.jsxs("span",{className:"pt-catch-variant",children:[fe.variantCatch.byLegendaryTrophy?"🌟 传奇巨物必出·":"✨ ",fe.variantCatch.variantName,"异色"]}):null,fe?.spiritEggDrop?e.jsxs("span",{className:"pt-catch-egg",children:["🥚 掉得",fe.spiritEggDrop==="rare"?"星渊圣蛋":"潮汐灵蛋"]}):null,(fe?.spiritDewBonus>0||fe?.trophyGleamBonus>0)?e.jsxs("span",{className:"pt-catch-trophy-bonus",children:["👑 巨物馈赠",fe.spiritDewBonus>0?` 海灵露+${fe.spiritDewBonus}`:"",fe.trophyGleamBonus>0?` 微光+${fe.trophyGleamBonus}`:""]}):null,',
      )
      .replace(
        'for(const h of r){const m=n.fishRarityMultipliers[h]??1,p=i.rarityMultipliers[h]??1;d[h]=Math.max(0,m+p-1)}',
        'for(const h of r){const m=n.fishRarityMultipliers[h]??1,p=i.rarityMultipliers[h]??1,x=Math.max(0,Number(t.extraMultipliers?.[h]??1));d[h]=Math.max(0,m+p-1)*x}',
      )
      .replace(
        'fl=Tt&&Oe?lS({selectedLuck:(un?.effectiveLuck??Ae.luck+Tt.luck)-Tt.luck,baitDefinitionId:Tt.id,weatherId:Oe.id}).probabilities:[]',
        'fl=Tt&&Oe?lS({selectedLuck:(un?.effectiveLuck??Ae.luck+Tt.luck)-Tt.luck,baitDefinitionId:Tt.id,weatherId:Oe.id,extraMultipliers:d.data.rarityWeightMultipliers}).probabilities:[]',
      )
      .replace(
        'function o$(t){return t.filter(n=>n.buffType==="strength"||n.buffType==="luck").map(n=>{const i=Dy(n);if(i===null)return null;const r=n.buffType==="strength"?"力量":"运气";return{...i,value:`${r} ${i.value}`}}).filter(n=>n!==null)}',
        'function o$(t){const lbl={strength:"力量",luck:"运气",intelligence:"智力",endurance:"耐力",high_rarity:"传说~奥秘权重",treasure:"寻宝权重",weight:"鱼体重",trophy_rate:"巨物率",extra_fish:"额外+1条鱼"};return t.filter(n=>Object.prototype.hasOwnProperty.call(lbl,n.buffType)).map(n=>{const i=Dy(n);if(i===null)return null;return{...i,value:`${lbl[n.buffType]} ${i.value}`}}).filter(n=>n!==null)}',
      )
      .replace(
        'function aS(t){const n={permanentGrowthBasisPoints:t.permanentGrowthBasisPoints??0,artifactBasisPoints:t.artifactBasisPoints??0,weatherBasisPoints:t.weatherBasisPoints??0,wisdomBasisPoints:t.wisdomBasisPoints??0,guildBasisPoints:t.guildBasisPoints??0,partyBasisPoints:t.partyBasisPoints??0,shopBasisPoints:t.shopBasisPoints??0,eventBasisPoints:t.eventBasisPoints??0};for(const[r,l]of Object.entries(n))if(!Number.isInteger(l)||l<-rc)throw new RangeError(`${r} must be an integer no smaller than -10,000`);const i=[n.weatherBasisPoints,n.artifactBasisPoints,n.wisdomBasisPoints,n.guildBasisPoints,n.partyBasisPoints,n.shopBasisPoints,n.eventBasisPoints].reduce((r,l)=>r*(1+l/rc),1);return{...n,combinedMultiplierBasisPoints:Math.round(i*rc)}}function H9(t){const n=aS(t);return[n.permanentGrowthBasisPoints,n.artifactBasisPoints,n.weatherBasisPoints,n.wisdomBasisPoints,n.guildBasisPoints,n.partyBasisPoints,n.shopBasisPoints,n.eventBasisPoints].reduce((i,r)=>i*(1+r/rc),1)}',
        'function aS(t){const n={permanentGrowthBasisPoints:t.permanentGrowthBasisPoints??0,artifactBasisPoints:t.artifactBasisPoints??0,weatherBasisPoints:t.weatherBasisPoints??0,wisdomBasisPoints:t.wisdomBasisPoints??0,guildBasisPoints:t.guildBasisPoints??0,partyBasisPoints:t.partyBasisPoints??0,shopBasisPoints:t.shopBasisPoints??0,eventBasisPoints:t.eventBasisPoints??0,specialBaitBasisPoints:t.specialBaitBasisPoints??0,compassBasisPoints:t.compassBasisPoints??0,bondBasisPoints:t.bondBasisPoints??0,migrationBasisPoints:t.migrationBasisPoints??0,voidRiftBasisPoints:t.voidRiftBasisPoints??0,voidFishpediaBasisPoints:t.voidFishpediaBasisPoints??0,aquariumBasisPoints:t.aquariumBasisPoints??0,variantFishpediaBasisPoints:t.variantFishpediaBasisPoints??0};for(const[r,l]of Object.entries(n))if(!Number.isInteger(l)||l<-rc)throw new RangeError(`${r} must be an integer no smaller than -10,000`);const i=[n.weatherBasisPoints,n.artifactBasisPoints,n.wisdomBasisPoints,n.guildBasisPoints,n.partyBasisPoints,n.shopBasisPoints,n.eventBasisPoints,n.specialBaitBasisPoints,n.compassBasisPoints,n.bondBasisPoints,n.migrationBasisPoints,n.voidRiftBasisPoints,n.voidFishpediaBasisPoints,n.aquariumBasisPoints,n.variantFishpediaBasisPoints].reduce((r,l)=>r*(1+l/rc),1);return{...n,combinedMultiplierBasisPoints:Math.round(i*rc)}}function H9(t){const n=aS(t);return[n.permanentGrowthBasisPoints,n.artifactBasisPoints,n.weatherBasisPoints,n.wisdomBasisPoints,n.guildBasisPoints,n.partyBasisPoints,n.shopBasisPoints,n.eventBasisPoints,n.specialBaitBasisPoints,n.compassBasisPoints,n.bondBasisPoints,n.migrationBasisPoints,n.voidRiftBasisPoints,n.voidFishpediaBasisPoints,n.aquariumBasisPoints,n.variantFishpediaBasisPoints].reduce((i,r)=>i*(1+r/rc),1)}',
      )
      .replace(
        'function i5(t){const n=t.buffs.filter(l=>l.buffType==="experience"),i=n.filter(l=>l.source!=="admin_event"&&l.source!=="reincarnation_catch_up").reduce((l,o)=>l+o.bonusBasisPoints,0),r=n.filter(l=>l.source==="admin_event"||l.source==="reincarnation_catch_up").reduce((l,o)=>l+o.bonusBasisPoints,0);return aS({permanentGrowthBasisPoints:t.mapBasisPoints+t.talentBasisPoints,artifactBasisPoints:t.artifactBasisPoints??0,weatherBasisPoints:t.weatherBasisPoints,wisdomBasisPoints:t.intelligenceBasisPoints,guildBasisPoints:t.guildTotemBasisPoints+t.guildBoostBasisPoints,partyBasisPoints:t.partyBasisPoints,shopBasisPoints:i,eventBasisPoints:r})}',
        'function i5(t){const n=t.buffs.filter(l=>l.buffType==="experience"),ex=new Set(["admin_event","reincarnation_catch_up","special_bait","tide_compass","fishpedia_bonds","fish_migration","void_rift","void_fishpedia","arcane_aquarium","variant_fishpedia"]),i=n.filter(l=>!ex.has(l.source)).reduce((l,o)=>l+o.bonusBasisPoints,0),r=n.filter(l=>l.source==="admin_event"||l.source==="reincarnation_catch_up").reduce((l,o)=>l+o.bonusBasisPoints,0),sb=n.filter(l=>l.source==="special_bait").reduce((l,o)=>l+o.bonusBasisPoints,0),cp=n.filter(l=>l.source==="tide_compass").reduce((l,o)=>l+o.bonusBasisPoints,0),bd=n.filter(l=>l.source==="fishpedia_bonds").reduce((l,o)=>l+o.bonusBasisPoints,0),mg=n.filter(l=>l.source==="fish_migration").reduce((l,o)=>l+o.bonusBasisPoints,0),vr=n.filter(l=>l.source==="void_rift").reduce((l,o)=>l+o.bonusBasisPoints,0),vf=n.filter(l=>l.source==="void_fishpedia").reduce((l,o)=>l+o.bonusBasisPoints,0),aq=n.filter(l=>l.source==="arcane_aquarium").reduce((l,o)=>l+o.bonusBasisPoints,0),vp=n.filter(l=>l.source==="variant_fishpedia").reduce((l,o)=>l+o.bonusBasisPoints,0);return aS({permanentGrowthBasisPoints:t.mapBasisPoints+t.talentBasisPoints,artifactBasisPoints:t.artifactBasisPoints??0,weatherBasisPoints:t.weatherBasisPoints,wisdomBasisPoints:t.intelligenceBasisPoints,guildBasisPoints:t.guildTotemBasisPoints+t.guildBoostBasisPoints,partyBasisPoints:t.partyBasisPoints,shopBasisPoints:i,eventBasisPoints:r,specialBaitBasisPoints:sb,compassBasisPoints:cp,bondBasisPoints:bd,migrationBasisPoints:mg,voidRiftBasisPoints:vr,voidFishpediaBasisPoints:vf,aquariumBasisPoints:aq,variantFishpediaBasisPoints:vp})}',
      )
      .replace(
        'const o=i5(t),d=t.buffs.filter(g=>g.buffType==="experience"&&g.source!=="admin_event"&&g.source!=="reincarnation_catch_up"),h=t.buffs.filter(g=>g.buffType==="experience"&&(g.source==="admin_event"||g.source==="reincarnation_catch_up")),m=g=>g.length>0?g.map(b=>`${b.displayTag} ${Zi(b.bonusBasisPoints)}`).join(" · "):"当前无生效来源",p=[{id:"permanent-growth",label:"永久成长",basisPoints:o.permanentGrowthBasisPoints,detail:`地图专精 ${Zi(t.mapBasisPoints)} · 全局天赋 ${Zi(t.talentBasisPoints)}`},{id:"artifact",label:"神器",basisPoints:o.artifactBasisPoints,detail:`经验恩赐 ${Zi(t.artifactBasisPoints??0)}`},{id:"weather",label:"天气",basisPoints:o.weatherBasisPoints,detail:`${t.weatherName}天气`},{id:"wisdom",label:"智慧",basisPoints:o.wisdomBasisPoints,detail:"当前智力经验加成"},{id:"guild",label:"公会",basisPoints:o.guildBasisPoints,detail:`经验图腾 ${Zi(t.guildTotemBasisPoints)} · 区域增益 ${Zi(t.guildBoostBasisPoints)}`},{id:"party",label:"船队",basisPoints:o.partyBasisPoints,detail:`最近一杆由服务端结算 · ${String(t.partyEffectiveCrewCount)} 人同航`},{id:"shop",label:"商店",basisPoints:o.shopBasisPoints,detail:m(d)},{id:"event",label:"活动",basisPoints:o.eventBasisPoints,detail:m(h)}];',
        'const o=i5(t),ex=new Set(["admin_event","reincarnation_catch_up","special_bait","tide_compass","fishpedia_bonds","fish_migration","void_rift","void_fishpedia","arcane_aquarium","variant_fishpedia"]),d=t.buffs.filter(g=>g.buffType==="experience"&&!ex.has(g.source)),h=t.buffs.filter(g=>g.buffType==="experience"&&(g.source==="admin_event"||g.source==="reincarnation_catch_up")),sb=t.buffs.filter(g=>g.buffType==="experience"&&g.source==="special_bait"),cp=t.buffs.filter(g=>g.buffType==="experience"&&g.source==="tide_compass"),bd=t.buffs.filter(g=>g.buffType==="experience"&&g.source==="fishpedia_bonds"),mg=t.buffs.filter(g=>g.buffType==="experience"&&g.source==="fish_migration"),vr=t.buffs.filter(g=>g.buffType==="experience"&&g.source==="void_rift"),vf=t.buffs.filter(g=>g.buffType==="experience"&&g.source==="void_fishpedia"),aq=t.buffs.filter(g=>g.buffType==="experience"&&g.source==="arcane_aquarium"),vp=t.buffs.filter(g=>g.buffType==="experience"&&g.source==="variant_fishpedia"),m=g=>g.length>0?g.map(b=>`${b.displayTag} ${Zi(b.bonusBasisPoints)}`).join(" · "):"当前无生效来源",p=[{id:"permanent-growth",label:"永久成长",basisPoints:o.permanentGrowthBasisPoints,detail:`地图专精 ${Zi(t.mapBasisPoints)} · 全局天赋 ${Zi(t.talentBasisPoints)}`},{id:"artifact",label:"神器",basisPoints:o.artifactBasisPoints,detail:`经验恩赐 ${Zi(t.artifactBasisPoints??0)}`},{id:"weather",label:"天气",basisPoints:o.weatherBasisPoints,detail:`${t.weatherName}天气`},{id:"wisdom",label:"智慧",basisPoints:o.wisdomBasisPoints,detail:"当前智力经验加成"},{id:"guild",label:"公会",basisPoints:o.guildBasisPoints,detail:`经验图腾 ${Zi(t.guildTotemBasisPoints)} · 区域增益 ${Zi(t.guildBoostBasisPoints)}`},{id:"party",label:"船队",basisPoints:o.partyBasisPoints,detail:`最近一杆由服务端结算 · ${String(t.partyEffectiveCrewCount)} 人同航`},{id:"shop",label:"商店",basisPoints:o.shopBasisPoints,detail:m(d)},{id:"event",label:"活动",basisPoints:o.eventBasisPoints,detail:m(h)},{id:"special-bait",label:"特制鱼饵",basisPoints:o.specialBaitBasisPoints,detail:m(sb)},{id:"tide-compass",label:"潮汐罗盘",basisPoints:o.compassBasisPoints,detail:m(cp)},{id:"fishpedia-bonds",label:"图鉴羁绊",basisPoints:o.bondBasisPoints,detail:m(bd)},{id:"fish-migration",label:"自然迁徙",basisPoints:o.migrationBasisPoints,detail:m(mg)},{id:"void-rift",label:"裂隙词缀",basisPoints:o.voidRiftBasisPoints,detail:m(vr)},{id:"void-fishpedia",label:"虚空共鸣",basisPoints:o.voidFishpediaBasisPoints,detail:m(vf)},{id:"arcane-aquarium",label:"奥术水族馆",basisPoints:o.aquariumBasisPoints,detail:m(aq)},{id:"variant-fishpedia",label:"异色图鉴",basisPoints:o.variantFishpediaBasisPoints,detail:m(vp)}];',
      )
      .replace(
        'e.jsx("p",{children:"当前钓鱼结算使用的八个经验分区"})',
        'e.jsx("p",{children:"当前钓鱼结算使用的十六个独立经验乘区"})',
      )
      .replace(
        'e.jsx("strong",{children:"同一分区内的加成先相加，八个分区再彼此相乘。"})',
        'e.jsx("strong",{children:"同一乘区内的加成先相加，十六个独立乘区再彼此相乘。"})',
      )
      .replace(
        'children:"每杆经验 = 向下取整（基础经验 × 等级倍率 × 稀有度倍率 × 永久成长倍率 × 天气倍率 × 智力倍率 × 公会倍率 × 商店倍率 × 活动倍率）"',
        'children:"每杆经验 = 向下取整（基础经验 × 等级倍率 × 稀有度倍率 × 永久成长 × 神器 × 天气 × 智力 × 公会 × 船队 × 商店 × 活动 × 特制鱼饵 × 潮汐罗盘 × 图鉴羁绊 × 自然迁徙 × 裂隙与虚空共鸣 × 奥术水族馆 × 异色图鉴）"',
      )
      .replace(
        'children:"同一类经验加成先相加，不同类别再相乘；整杆经验只在全部倍率计算完成后向下取整。"',
        'children:"同一乘区内的加成先相加，各独立乘区再彼此相乘（奥术水族馆与异色图鉴均为独立乘区，不与商店等其他加成叠加稀释）；整杆经验只在全部倍率计算完成后向下取整。"',
      )
      .replace(
        '16,000–16,999 级为基础值 2 倍，17,000–17,999 级为 3 倍，18,000–19,999 级为 5 倍。 20,000 级封顶后仍会累计经验，但不再升级。',
        '16,000–16,999 级为基础值 2 倍，17,000–17,999 级为 3 倍，18,000–19,999 级为 5 倍；转生后升级所需经验按（1 + 0.25×转数）线性递增（1 转 ×1.25、2 转 ×1.5、3 转 ×1.75）。20,000 级封顶后不再升级。',
      )
      .replace(
        'className:"player-name-avatar","data-avatar-source":p.imagePath.startsWith("/fish/")?"fish":"catalog",children:',
        'className:"player-name-avatar","data-avatar-source":p.imagePath.startsWith("/fish/")?"fish":"catalog","data-avatar-frame":p.frameId||void 0,children:',
      )
      .replace(
        'className:"account-button",to:`/players/${String(m.publicId)}`,title:"查看个人资料","aria-label":"查看个人资料",children:e.jsx(Re,{src:m.avatar.imagePath',
        'className:"account-button",to:`/players/${String(m.publicId)}`,title:"查看个人资料","aria-label":"查看个人资料","data-avatar-frame":m.avatar?.frameId||void 0,children:e.jsx(Re,{src:m.avatar.imagePath',
      )
      .replace(
        'function k$(){const t=Pe(),n=Sy(),i=Gw(),r=Z(Ye()),l=Z(Ut()),o=r.data.player,d=Z(Sn()),',
        'function k$(){const t=Pe();x.useEffect(()=>{const rf=()=>t.invalidateQueries({queryKey:Sn().queryKey});window.__REELAX_REFRESH_FISHING_STATE__=rf;return()=>{if(window.__REELAX_REFRESH_FISHING_STATE__===rf)delete window.__REELAX_REFRESH_FISHING_STATE__}},[t]);const n=Sy(),i=Gw(),r=Z(Ye()),l=Z(Ut()),o=r.data.player,d=Z(Sn()),',
      )
      .replace(
        'e.jsxs("small",{children:["等级 ",p.applicantLevel," · 申请时间：",e.jsx("time",{dateTime:p.createdAt,children:da(p.createdAt)})]})',
        'e.jsxs("small",{children:[e.jsx(Lw,{count:p.applicantReincarnationRound??p.reincarnationRound}),"等级 ",p.applicantLevel," · 申请时间：",e.jsx("time",{dateTime:p.createdAt,children:da(p.createdAt)})]})',
      )
      .replace(
        'e.jsx(mt,{identity:{publicId:n.publicId,nickname:n.nickname,guildTag:n.guildTag,equippedTitle:n.equippedTitle,nameStyle:n.nameStyle},showAvatar:!1})',
        'e.jsx(mt,{identity:{publicId:n.publicId,nickname:n.nickname,guildTag:n.guildTag,level:n.level,reincarnationRound:n.reincarnationRound,equippedTitle:n.equippedTitle,nameStyle:n.nameStyle},showAvatar:!1})',
      )
      .replace(
        'e.jsxs("dd",{children:[e.jsx("strong",{children:l.value.toLocaleString("zh-CN")}),e.jsx("span",{children:l.rank===null?"-":`(#${l.rank.toLocaleString("zh-CN")})`})]})',
        'e.jsxs("dd",{children:[e.jsxs("strong",{className:l.category==="level"?"profile-level-metric-value":void 0,children:[l.category==="level"?e.jsx(Lw,{count:l.reincarnationRound}):null,l.value.toLocaleString("zh-CN")]}),e.jsx("span",{children:l.rank===null?"-":`(#${l.rank.toLocaleString("zh-CN")})`})]})',
      )
      .replace(
        'function yG({level:t,rankings:n}){const i=n.status==="generating"?void 0:n.playerStatistics.find(o=>o.category==="level"),r=t>=iS,l=r?100:i?.experienceToNextLevel?Math.min(100,(i.currentExperience??0)/i.experienceToNextLevel*100):0;return e.jsxs("div",{className:"profile-level-line",children:[e.jsxs("span",{children:[e.jsx(Cc,{"aria-hidden":"true"}),"等级 ",t.toLocaleString("zh-CN")]}),',
        'function yG({level:t,reincarnationRound:d,rankings:n}){const i=n.status==="generating"?void 0:n.playerStatistics.find(o=>o.category==="level"),r=t>=iS,l=r?100:i?.experienceToNextLevel?Math.min(100,(i.currentExperience??0)/i.experienceToNextLevel*100):0,h=d??i?.reincarnationRound??0;return e.jsxs("div",{className:"profile-level-line",children:[e.jsxs("span",{children:[e.jsx(Cc,{"aria-hidden":"true"}),e.jsx(Lw,{count:h}),"等级 ",t.toLocaleString("zh-CN")]}),',
      )
      .replace(
        'e.jsx(yG,{level:h.data.identity.level,rankings:m.data.rankings})',
        'e.jsx(yG,{level:h.data.identity.level,reincarnationRound:h.data.identity.reincarnationRound,rankings:m.data.rankings})',
      )
      .replace(
        'g=Be({mutationFn:()=>ee("/api/player-profile/avatar",{method:"PUT",body:{avatarId:i}}),onSuccess:b=>nx(n,b)});',
        'g=Be({mutationFn:()=>ee("/api/player-profile/avatar",{method:"PUT",body:{avatarId:i}}),onSuccess:b=>nx(n,b)});x.useEffect(()=>{const f=b=>{nx(n,b);if(typeof b?.relics==="number"){n.setQueryData(Ye().queryKey,u=>u&&{...u,player:{...u.player,relics:b.relics}});n.setQueryData(Bc,u=>u&&{...u,relics:b.relics})}if(b?.identity?.avatar?.id)r(b.identity.avatar.id)};window.__REELAX_SYNC_AVATAR_IDENTITY__=f;return()=>{if(window.__REELAX_SYNC_AVATAR_IDENTITY__===f)delete window.__REELAX_SYNC_AVATAR_IDENTITY__}},[n]);',
      )
      .replace(
        'Promise.all([t.invalidateQueries({queryKey:["daily-check-in-leaderboard"]}),t.invalidateQueries({queryKey:["chests"]})])',
        'Promise.all([t.invalidateQueries({queryKey:["daily-check-in-leaderboard"]}),t.invalidateQueries({queryKey:["chests"]}),...(n?.talentRewards?.fish?.length?[t.invalidateQueries({queryKey:["inventory"]})]:[]),...(n?.talentRewards?.artifacts?.length?[t.invalidateQueries({queryKey:["lighthouse"]})]:[])])',
      )
      .replaceAll('note:""}],available:!1}', 'note:""}],available:!0}')
      .replace(
        'const NS=[{version:"0.26.1",releasedAt:"2026-10-26",',
        'const NS=[{version:"0.8.2",releasedAt:"2026-12-23",title:"圣诞冬潮祭 · 极光许愿与圣诞鱼王",summary:"各位钓友，圣诞树的个人贡献奖励可以领取了！此前挂过的铃铛全部计入。刷新游戏，前往「圣诞树 → 个人贡献」查看进度。",changes:[{kind:"feature",description:"累计装点 500 枚铃铛即可领取首档奖励，共 6 档。达到 5,000 枚解锁称号「圣诞守护者」，12,000 枚解锁永久头像框「星耀圣诞树」。"},{kind:"feature",description:"全服圣诞树达到五阶后开放极光许愿。每次消耗 100 雪屋积分，支持十连。累计许愿 60 次可领「极夜许愿者」称号，100 次可领「永恒圣夜」头像框。"},{kind:"feature",description:"每钓到一条圣诞限定鱼，额外有 2% 机会钓到鱼王，最多 50 条必出。首钓可领奖，图鉴记录个人最大重量。跨年限定「时间圣龙」将于北京时间 12 月 31 日零点登场。"},{kind:"improvement",description:"每日钓鱼礼袜上限提高至 12 只，平安夜、圣诞节和元旦为 18 只，每杆掉率仍为 0.8%。普通礼袜开出奥秘指引的概率调至 0.3%，奇异结晶仍为 1%。"},{kind:"improvement",description:"圣诞限定鱼每杆概率调至 0.18%，祝福期间为 0.36%，保底调至 600 杆。已累计的保底杆数保留，鱼王仍按每条限定鱼独立判定。"},{kind:"improvement",description:"奥秘指引在雪屋限兑 1 件。累计拆袜 7 天的指引改为奇异结晶。许愿获取指引的概率为 0.3%，每人活动期间最多许愿获得 1 件。已获得的道具保留。"},{kind:"improvement",description:"优化手机端活动导航、飘雪效果和头像框试戴。垂钓与装点持续至 1 月 3 日，1 月 4 日至 5 日仍可许愿、领奖和兑换。"}]},{version:"0.8.1",releasedAt:"2026-12-19",title:"圣诞冬潮祭即将启幕与称号系统全面修复",summary:"2026「星雪极光夜 · 圣诞冬潮祭」上线预热（12/23 00:00 正式开启，01/03 23:59 结束），带来全服共筑星辉圣诞树、12 天圣诞日历与礼袜盲盒、6 种圣诞限定鱼、2 款限定动态头像光环与 2 个特效称号；同步全面修复称号获取、装备与样式显示问题。",changes:[{kind:"feature",description:"上线「星雪极光夜 · 圣诞冬潮祭」（12/19~12/22 预热预览，12/23 00:00~01/03 23:59 正式开启，01/04~01/05 兑奖宽限期）：钓鱼自动掉落圣诞铃铛、圣诞礼袜与 6 种独立圣诞限定鱼（120 杆保底）；全服共筑 5 阶星辉圣诞树激活全服极光祝福；12 天日历含平安夜/圣诞节/元旦金色超级礼袜；新增限定光环「星雪花环」「极光驯鹿冠」、限定称号「冬夜赠礼人」「极光圣诞之星」与可开关的全站飘雪特效。"},{kind:"fix",description:"修复灯塔限定 4 称号与世界 BOSS 遗珍 4 称号缺失无法装备的问题，并回填历史灯塔抽奖遗漏的称号记录；修复个人资料编辑页混入未解锁称号与成就领奖覆盖称号缓存的问题，全站补齐 169 个称号的 SVG 图标、配色与动态流光边框。"},{kind:"fix",description:"修复「溪谷博物志」「百川典藏家」「潮市行家」「百炼钓匠」「奥秘见证者」等成就无法完成或漏判的问题，并回填全服历史市场交易计数；「同行里程碑」5 个称号现支持累计心意值或抛竿数双途径解锁。"}]},{version:"0.8.0",releasedAt:"2026-12-19",title:"高转生终局玩法「虚空潮汐裂隙」上线、全服动态头像光环与爆率明细全面修复",summary:"新增每周轮换高转生终局异界海图「虚空潮汐裂隙」（3 阶深度门槛 + 6 大主题词缀 + 21 条账号绑定裂隙限定特殊鱼 + 周里程碑/星尘商店/深潜榜）与 6 款全服可见动态头像光环边框；同步修复生态与特制鱼饵爆率权重未计入概率数值、额外+1条鱼无触发提示及「其他加成」缺失等问题。",changes:[{kind:"feature",description:"新增高转生终局玩法「虚空潮汐裂隙」：开放 Ⅰ 阶浅层（3转 Lv.5,000 / 4转+）、Ⅱ 阶深层（5转 Lv.5,000 / 6转+）、Ⅲ 阶虚空（8转 Lv.5,000 / 9转+），每周一 00:00 轮换 6 大异界主题词缀（极重深渊 / 星流回响 / 永烬熔炉 / 岁海狂潮 / 双生镜像 / 万龙星界），混合高阶鱼池且普通/优秀鱼权重 -20%，裂隙内独立结算不触发千金引潮与个人/公会赛积分。"},{kind:"feature",description:"新增 21 条账号绑定裂隙限定特殊鱼（6 主题 × 3 + Ⅲ 阶专属 3 条虚空真神）：内建防非保底（神话 4 / 奇异 3 / 奥秘 2）、首获丰厚奖励、虚空图鉴永久共鸣（6/12/18/21 零消耗解锁全海图加成、专属称号与光环），多余特殊鱼支持锁定保护、高价 NPC 出售或分解为裂隙星尘与鱼肉精粹。"},{kind:"feature",description:"新增 6 款全服动态「头像光环边框」：潮汐微光环 / 永烬烈焰环 / 时镜流光环（星尘商店兑换）、虚空星环 / 万界归一环（虚空图鉴 18/21 与 21/21 解锁）、本周裂隙主宰（周深潜榜前 3 限时 7 天），可在「个人资料 → 头像」自由佩戴切换，排行榜/公会/船队/世界首领/全服播报实时可见。"},{kind:"fix",description:"修复奇异鱼/奥秘鱼（及传说/神话）高阶爆率权重未反映到「当前鱼获稀有度概率」数值且顶级饵下被加法稀释的问题：特制鱼饵（寻秘诱饵 +20%）、潮汐罗盘（寻秘 +8%）、生态图鉴羁绊、虚空裂隙与虚空共鸣现改为独立足额乘法乘区，并在钓鱼页概率面板实时精确显示。"},{kind:"fix",description:"修复「额外 +1 条鱼」（丰收鱼群 / 双生镜像）与「赛场逆潮」触发时未在最新鱼获中体现的问题，现触发后将在单杆鱼获旁醒目标注来源与额外数量；同时补全全部 4 种特制鱼饵及生态加成到钓鱼页「其他加成」列表，切换特制鱼饵即时刷新面板。"}]},{version:"0.7.3",releasedAt:"2026-12-18",title:"三大零消耗生态新玩法上线：图鉴羁绊、潮汐罗盘与鱼群迁徙",summary:"新增「生态图鉴羁绊（16 组永久收集共鸣）」「潮汐罗盘（5 种免费流派姿态）」「自然鱼群迁徙（每 2 小时自动轮换 3 处海域异象）」，零货币消耗、极低操作负担，并同步纳入钓鱼页经验/金币倍率明细展示。",changes:[{kind:"feature",description:"新增「生态图鉴羁绊」：覆盖全部 17 张海域共 16 组生态主题羁绊，无需消耗鱼类或金币，历史钓获即可自动激活一阶永久加成；组内任意 3 种鱼达到「肥硕」及以上体重可激活二阶翻倍巨物共鸣。"},{kind:"feature",description:"新增「潮汐罗盘（免费流派姿态）」：钓鱼页新增平潮、悟道（+8% 经验）、寻宝（+10% 装备/宝箱/遗物）、巨物（+8% 体重/+35% 巨物概率）、寻秘（+8% 传说~奥秘）5 种免费指针，支持按需随时切换并实时刷新倍率显示。"},{kind:"feature",description:"新增「自然鱼群迁徙」：每 2 小时免费轮换 3 处海域（丰收鱼群 / 巨兽巡游 / 古物暗流 / 灵汐涌动）并附下轮预告，已解锁海域支持一键切图前往。"},{kind:"improvement",description:"钓鱼页「经验加成 / 金币加成」及「经验倍率详情」现已完整展示潮汐罗盘、图鉴羁绊与自然迁徙的独立乘区，并修复自定义头像上传异常。"}]},{version:"0.7.2",releasedAt:"2026-12-17",title:"自定义头像上线、全站转生显示与公会赛奖励提升",summary:"新增自定义头像上传与服务端自动压缩（首次免费，后续每次修改消耗 1,000 遗物）；全站所有等级展示统一补齐转生徽章；公会赛金库金币奖励提升至 3 倍，并修复巨物鱼王榜操作卡死与高并发卡顿问题。",changes:[{kind:"feature",description:"新增自定义头像功能：可在「个人主页 → 编辑资料 → 头像」上传 JPG / PNG / WebP / GIF（≤ 2 MB、64×64 ~ 2048×2048），服务端自动居中裁切并压缩为 256×256 WebP；首次上传免费，之后每次修改消耗 1,000 遗物，已上传与自带头像间切换免费。"},{kind:"improvement",description:"全站所有显示等级的位置统一展示转生等级：补齐个人主页等级条与统计项、个人赛/公会赛/周赛榜、公会名录与入会申请、船队名录与成员、世界 BOSS、奥秘献祭、每日签到榜及全服播报等转生徽章。"},{kind:"improvement",description:"公会赛金库金币奖励大幅提升至 3 倍，回馈积极参与公会赛事的成员。"},{kind:"fix",description:"修复巨物鱼王榜与千金引潮页面操作时偶发卡死的问题，并全面优化服务端多进程并发与数据库查询性能。"}]},{version:"0.7.1",releasedAt:"2026-12-14",title:"特制鱼饵工坊上线与巨物称重体系优化",summary:"商店新增「鱼饵工坊」支持分解多余鱼获提炼鱼肉精粹并合成 4 种策略特制鱼饵；同步优化巨物称重概率、统一巨物破纪录无上限奖励，并将每周巨物赛移入赛事页。",changes:[{kind:"feature",description:"商店新增「鱼饵工坊」：可将背包内普通~传说未锁定鱼获一键分解为鱼肉精粹，合成「巨物诱饵」「聚宝诱饵」「顿悟诱饵」「寻秘诱饵」，独立于常规鱼饵叠加生效并在钓鱼页一键切换。"},{kind:"feature",description:"钓鱼页「最新鱼获」卡片新增鱼重量与品相展示；「每周巨物赛」移至赛事页独立分页，世界事件「巨物鱼王榜」聚焦海域鱼王纪录与全服巨物墙。"},{kind:"improvement",description:"巨物破纪录即时奖励改为钓起巨物或传奇巨物并刷新全服纪录时统一发放（神话结晶×1 + 传说结晶×2 + 灯塔抽奖×1 + 炉岩碳×3），去除每日领奖次数限制，并展示个人当日领奖明细。"},{kind:"improvement",description:"调整称重为每杆 1 次并优化巨物/传奇巨物触发概率，避免多鱼数量异常放大爆率；全服破纪录播报降噪并下移悬浮弹窗位置。"}]},{version:"0.7.0",releasedAt:"2026-12-14",title:"巨物称重、海域鱼王榜与结晶兑换上线",summary:"新增「巨物称重 & 海域鱼王榜」与每周巨物锦标赛、商店「结晶兑换」、千金引潮多地图与积分商店，并修复多项体验与数值问题。",changes:[{kind:"feature",description:"世界事件新增「巨物鱼王榜」：每次抛竿均会称重并划分普通/肥硕/巨物/传奇巨物 4 档品相，刷新全服鱼种纪录可获即时奖励并全服播报。"},{kind:"feature",description:"新增「每周巨物锦标赛」：每周自动轮换目标鱼种，比拼单条最重体重，周日 23:59 自动结算发放奇异/神话/传说结晶、灯塔抽奖、碎片礼盒与炉岩碳奖励。"},{kind:"feature",description:"商店 → 兑换新增「结晶兑换」：支持 7 传说结晶 → 1 神话结晶、5 神话结晶 → 1 奇异结晶、1 奇异结晶 → 4 神话结晶，无每周额度限制。"},{kind:"feature",description:"千金引潮支持多地图同时开启，新增排名积分与积分兑换商店，并优化分段钓位概率与冷却机制。"},{kind:"fix",description:"修复千金引潮面板按钮无法点击、转生等级排行榜排序、转生魔法石词条与拆卸异常等问题。"}]},{version:"0.26.1",releasedAt:"2026-10-26",',
      );
    // Historical builds reused version numbers. Preserve the ledger and distinguish entries by date.
    let output = content
      .replace('const NS=[{version:"0.8.2",', () => `const NS=[${JSON.stringify(playerRelease)},{version:"0.8.2",`)
      .replace(']},t.version)})})]})}function vK()', ']},t.version+"@"+t.releasedAt)})})]})}function vK()');
    if (file === 'index-barter-lock-82627974d0c8.js' && !output.includes(`const NS=[${JSON.stringify(playerRelease)},`)) {
      throw new Error('Player release entry missing from the frontend bundle.');
    }
    if (file === 'index-barter-lock-82627974d0c8.js' && content.includes('available:!1')) {
      throw new Error('Unavailable reincarnation talents still remain in bundle.');
    }
    if (file === 'index-barter-lock-82627974d0c8.js' &&
        (!content.includes('buffPreview=(function fishingBuffPreview') || !content.includes('Ae=buffPreview.stats,'))) {
      throw new Error('Fishing preview source changed, check buff calculations before publishing.');
    }
    if (file === 'index-barter-lock-82627974d0c8.js' &&
        (!content.includes('aquariumBasisPoints') ||
         !content.includes('variantFishpediaBasisPoints') ||
         !content.includes('当前钓鱼结算使用的十六个独立经验乘区') ||
         !content.includes('十六个独立乘区再彼此相乘') ||
         !content.includes('转生后升级所需经验按'))) {
      throw new Error('Aquarium / Variant Fishpedia independent multiplier zone or reincarnation copy missing from frontend bundle.');
    }
    if (file === 'index-barter-lock-82627974d0c8.js' &&
        (!content.includes('id:"variant_spirit"') ||
         !content.includes('id:"trophy_rift"') ||
         !content.includes('全服出货记录'))) {
      throw new Error('Unified global notifications UI patch missing from frontend bundle.');
    }
    if (file === 'index-barter-lock-82627974d0c8.js') {
      // Mount registered features under the signed-in layout. Keep the original
      // route fallback and native NavLink handling for the rest of the game.
      const inject = (anchor, replacement) => {
        if (output.split(anchor).length !== 2) throw new Error(`Player layout changed near ${anchor}`);
        output = output.replace(anchor, () => replacement);
      };
      // Remove the recovered local gold formula. The API supplies the same boundaries
      // as the roll, including rift base values and the live character's fixed bonuses.
      const oldGold = output.match(/function uM\(t,n\)\{[^]*?(?=function hM\(t\))/);
      if (!oldGold || oldGold[0].length > 1400) throw new Error('Gold range helper changed');
      inject(oldGold[0], '');
      inject('const i=hM(t),{range:[r,l],bonusBreakdown:o}=uM(t,i),d=1+((t.modifiers?.mapDirectGoldBonusBasisPoints??0)+(t.modifiers?.globalDirectGoldBonusBasisPoints??0))/1e4;',
        'const i=hM(t);');
      inject('directGoldMin:Math.floor(r*d),directGoldMax:Math.floor(l*d),directGoldBonusBreakdown:o,', '');
      inject('globalDirectGoldBonusBasisPoints:Si,', '');
      inject('gl=d$({breakdown:un?.directGoldBonusBreakdown??null,weatherName:h.weather.name,weatherEndsAt:h.weather.endsAt,mapBasisPoints:Ze.mapDirectGoldBonusBasisPoints,',
        'gl=d$({breakdown:goldInfo?.directGoldBonusBreakdown??null,weatherName:goldInfo?.weatherName??h.weather.name,weatherEndsAt:goldInfo?.weatherEndsAt??h.weather.endsAt,mapBasisPoints:goldInfo?Math.round((goldInfo.mastery-1)*10000):0,');
      inject('dg("steady-income","稳定收益",n.talentRangeBonus)', 'dg("steady-income","天赋与神器",n.talentRangeBonus)');
      inject('un?`${un.directGoldMin.toLocaleString("zh-CN")}–${un.directGoldMax.toLocaleString("zh-CN")}`:"--"',
        'goldInfo?`${goldInfo.directGoldMin.toLocaleString("zh-CN")}–${goldInfo.directGoldMax.toLocaleString("zh-CN")}`:"--"');
      inject('function k$(){', GoldDetails.toString() + '\nfunction k$(){');
      inject('[ne,U]=x.useState(!1),L=S.get', '[ne,U]=x.useState(!1),[goldOpen,setGoldOpen]=x.useState(false),closeGold=x.useCallback(()=>setGoldOpen(false),[]),L=S.get');
      inject('e.jsx("span",{className:"configuration-label",children:"金币加成"})',
        'e.jsxs("button",{className:"configuration-label experience-label",type:"button",disabled:!goldInfo,"aria-label":"查看金币倍率详情","aria-haspopup":"dialog","aria-expanded":goldOpen,onClick:()=>setGoldOpen(true),children:[e.jsx("span",{children:"金币加成"}),e.jsx("strong",{children:goldInfo?"×"+goldInfo.multiplier.toLocaleString("zh-CN",{minimumFractionDigits:2,maximumFractionDigits:4}):"--"})]})');
      inject('ne?e.jsx(_$,{input:pl,', 'goldOpen&&goldInfo?e.jsx(GoldDetails,{react:x,closeIcon:Qe,preview:goldInfo,buffs:d.data.activeBuffs,onClose:closeGold}):null,ne?e.jsx(_$,{input:pl,');
      inject('const MO=[', 'const reelaxFeatures=window.__REELAX_SIDEBAR__?.connect(x,_k,ll,Zn,Pe,um,ee);const MO=[');
      inject('{label:"经济",entries:', '{featureGroup:"explore"},{label:"经济",entries:');
      inject('{label:"排行榜",icon:Ja,path:"/leaderboards"}', '{featureGroup:"social"},{label:"排行榜",icon:Ja,path:"/leaderboards"}');
      inject('MO.map(j=>e.jsxs("div"', 'MO.map(j=>j.featureGroup?reelaxFeatures&&e.jsx(reelaxFeatures.Group,{group:j.featureGroup,close:()=>l(!1)},j.featureGroup):e.jsxs("div"');
      inject('j.entries.map(k=>{const N=k.icon', 'j.entries.map(k=>{if(k.featureGroup)return reelaxFeatures&&e.jsx(reelaxFeatures.Group,{group:k.featureGroup,close:()=>l(!1)},k.featureGroup);const N=k.icon');
      inject('e.jsx(At,{path:"/fishing",', '...(reelaxFeatures?.routes(At)??[]),e.jsx(At,{path:"/fishing",');
      const hash = createHash('sha256').update(output).digest('hex').slice(0, 12);
      index = index.replace(`${file}?v=20261207-4`, `${file}?v=${playerRelease.version}-${hash}`);
    }
    fs.writeFileSync(path.join(dist, 'assets', file), output);
  } else {
    fs.copyFileSync(source, path.join(dist, 'assets', file));
  }
}
fs.writeFileSync(path.join(dist, 'index.html'), index);
console.log('current player frontend assembled at dist/index.html');
