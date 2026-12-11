import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const recovered = path.join(root, 'recovered');
const dist = path.join(root, 'dist');
let index = fs.readFileSync(path.join(recovered, 'index.html'), 'utf8');
index = index.replaceAll('https://static.reelax.cn', '');
index = index.replace(/<link rel="canonical"[^>]*>/i, '');
index = index.replace('index-barter-lock-82627974d0c8.js?v=20261207-4', 'index-barter-lock-82627974d0c8.js?v=20261209-7');
if (!index.includes('/site-config.js')) index = index.replace('</body>', '  <script src="/site-config.js?v=20261027-1"></script>\n</body>');
if (!index.includes('/golden-tide.css')) index = index.replace('</head>', '  <link rel="stylesheet" href="/golden-tide.css?v=20261211-7" />\n</head>');
if (!index.includes('/golden-tide.js')) index = index.replace('</body>', '  <script src="/golden-tide.js?v=20261211-9"></script>\n</body>');
fs.writeFileSync(path.join(dist, 'index.html'), index);
fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
for (const file of fs.readdirSync(path.join(recovered, 'assets'))) {
  const source = path.join(recovered, 'assets', file);
  if (/\.(?:js|css)$/i.test(file)) {
    const content = fs.readFileSync(source, 'utf8')
      .replaceAll('https://static.reelax.cn', '')
      .replaceAll('https://main.api.reelax.cn', '')
      .replaceAll('https://sync.api.reelax.cn', '')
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
        't.itemId==="arcane_guidance"?e.jsxs(e.Fragment,{children:[e.jsxs("h3",{children:["已激活 ",b.quantityOpened.toLocaleString("zh-CN")," 层奥秘指引"]}),e.jsx("p",{children:"接下来的抛竿将必定钓得当前地图的奥秘鱼（不重置原有保底）。"}),e.jsxs("dl",{children:[e.jsxs("div",{children:[e.jsx("dt",{children:"本次激活"}),e.jsxs("dd",{children:[b.quantityOpened.toLocaleString("zh-CN")," 层"]})]}),e.jsxs("div",{children:[e.jsx("dt",{children:"当前生效层数"}),e.jsxs("dd",{children:[(b.activeCharges??b.quantityOpened).toLocaleString("zh-CN")," 层"]})]})]})]}):e.jsxs(e.Fragment,{children:[e.jsxs("h3",{children:["已开启 ",b.quantityOpened.toLocaleString("zh-CN")," 个礼盒"]}),e.jsx("p",{children:"奖励已经存入你的账户。"}),e.jsxs("dl",{children:[e.jsxs("div",{children:[e.jsx("dt",{children:"获得遗物"}),e.jsx("dd",{children:b.rewards.relics.toLocaleString("zh-CN")})]}),e.jsxs("div",{children:[e.jsx("dt",{children:"获得奥秘碎片"}),e.jsx("dd",{children:b.rewards.fragments.toLocaleString("zh-CN")})]})]})]})',
      )
      .replace(
        '{id:"relic_fragment_gift_box",name:"遗物碎片礼盒",description:"开启后固定获得 800 遗物和 80 奥秘碎片。",definitionVersion:"v2",imagePath:"/items/relic-fragment-gift-box.webp",marketSellerFeeBasisPoints:1800,openReward:{relics:800,fragments:80},category:"consumable"}',
        '{id:"relic_fragment_gift_box",name:"遗物碎片礼盒",description:"开启后固定获得 800 遗物和 80 奥秘碎片。",definitionVersion:"v2",imagePath:"/items/relic-fragment-gift-box.webp",marketSellerFeeBasisPoints:1800,openReward:{relics:800,fragments:80},category:"consumable"},{id:"arcane_guidance",name:"奥秘指引",description:"使用后获得 1 层「奥秘指引」，使下一杆必定钓得当前地图的奥秘鱼 1 条（可叠加层数，不重置原有奥秘保底；奥秘涌流期间抛竿有概率掉落，可在道具市场交易）。",definitionVersion:"v1",imagePath:"/items/arcane-guidance.webp",marketSellerFeeBasisPoints:1800,openReward:{relics:0,fragments:0,guidanceCharges:1},category:"consumable"}',
      )
      .replace(
        'ae.openReward?e.jsxs("button",{className:"primary-button",type:"button",disabled:U<1,onClick:()=>D(!0),children:[e.jsx(sn,{"aria-hidden":"true"}),"开启礼盒"]})',
        'ae.openReward?e.jsxs("button",{className:"primary-button",type:"button",disabled:U<1,onClick:()=>D(!0),children:[e.jsx(sn,{"aria-hidden":"true"}),ae.itemId==="arcane_guidance"?"使用道具":"开启礼盒"]})',
      )
      .replace(
        'const P2=[{id:"arcane",label:"奥秘",emptyMessage:"还没有奥秘鱼获记录"},{id:"exotic",label:"奇异",emptyMessage:"还没有奇异鱼获记录"},{id:"gift_box",label:"遗物碎片宝箱",emptyMessage:"还没有遗物碎片礼盒记录"}];',
        'const P2=[{id:"arcane",label:"奥秘",emptyMessage:"还没有奥秘鱼获记录"},{id:"exotic",label:"奇异",emptyMessage:"还没有奇异鱼获记录"},{id:"gift_box",label:"遗物碎片宝箱",emptyMessage:"还没有遗物碎片礼盒记录"},{id:"arcane_guidance",label:"奥秘指引",emptyMessage:"还没有奥秘指引掉落记录"}];',
      )
      .replace(
        'n==="gift_box"?e.jsx(Zr,{"aria-hidden":"true"}):e.jsx(xn,{"aria-hidden":"true"})',
        '(n==="gift_box"||n==="arcane_guidance")?e.jsx(Zr,{"aria-hidden":"true"}):e.jsx(xn,{"aria-hidden":"true"})',
      )
      .replace(
        'v>0?e.jsxs("span",{children:["获得遗物碎片礼盒 ×",v.toLocaleString("zh-CN"),"，礼盒已放入道具背包"]}):null',
        'v>0?Object.entries(b.reduce((R,A)=>{const q=Number(A.rewards?.itemQuantity??0);if(q>0){const nm=A.rewards?.itemName||"遗物碎片礼盒";R[nm]=(R[nm]||0)+q}return R},{})).map(([nm,q])=>e.jsxs("span",{children:["获得",nm," ×",Number(q).toLocaleString("zh-CN"),"，已放入道具背包"]},nm)):null',
      )
      .replace(
        'p&&h!==null?e.jsxs("dl",{className:"item-open-preview",children:[e.jsxs("div",{children:[e.jsx("dt",{children:"预计获得遗物"}),e.jsx("dd",{children:(p.relics*h).toLocaleString("zh-CN")})]}),e.jsxs("div",{children:[e.jsx("dt",{children:"预计获得奥秘碎片"}),e.jsx("dd",{children:(p.fragments*h).toLocaleString("zh-CN")})]})]}):null',
        'p&&h!==null?(t.itemId==="arcane_guidance"?e.jsxs("dl",{className:"item-open-preview",children:[e.jsxs("div",{children:[e.jsx("dt",{children:"预计激活奥秘指引"}),e.jsxs("dd",{children:[h.toLocaleString("zh-CN")," 层"]})]}),e.jsxs("div",{children:[e.jsx("dt",{children:"生效规则"}),e.jsx("dd",{children:"后续抛竿必出当前地图奥秘鱼，不重置原保底"})]})]}):e.jsxs("dl",{className:"item-open-preview",children:[e.jsxs("div",{children:[e.jsx("dt",{children:"预计获得遗物"}),e.jsx("dd",{children:(p.relics*h).toLocaleString("zh-CN")})]}),e.jsxs("div",{children:[e.jsx("dt",{children:"预计获得奥秘碎片"}),e.jsx("dd",{children:(p.fragments*h).toLocaleString("zh-CN")})]})]})):null',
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
      );
    fs.writeFileSync(path.join(dist, 'assets', file), content);
  } else {
    fs.copyFileSync(source, path.join(dist, 'assets', file));
  }
}
console.log('current player frontend assembled at dist/index.html');
