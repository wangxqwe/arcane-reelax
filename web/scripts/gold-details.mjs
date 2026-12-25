// Inlined in the player bundle. React and the close icon come from the game shell.
export function GoldDetails({ react, closeIcon, preview: p, buffs, onClose }) {
  const h = react.createElement;
  const close = react.useRef(null);
  react.useEffect(() => {
    const trigger = document.activeElement;
    const keys = event => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'Tab') { event.preventDefault(); close.current?.focus(); }
    };
    document.addEventListener('keydown', keys);
    close.current?.focus();
    return () => {
      document.removeEventListener('keydown', keys);
      trigger?.focus({ preventScroll: true });
    };
  }, [onClose]);

  const num = value => value.toLocaleString('zh-CN', { maximumFractionDigits: 6 });
  const range = (low, high) => num(low) + '–' + num(high);
  const total = '×' + num(p.multiplier);
  const source = row => {
    if (row.id?.startsWith('christmas-tree:')) return 'regular';
    return ({
      admin_event: 'event', special_bait: 'bait', tide_compass: 'compass',
      fishpedia_bonds: 'bonds', arcane_aquarium: 'aquarium', variant_fishpedia: 'variant',
    })[row.source] || 'regular';
  };
  const groups = [
    ['mastery', '地图专精', '当前海域专精'],
    ['regular', '常规增益', '个人、全服及圣诞树祝福'],
    ['event', '活动增益', '限时活动'],
    ['bait', '特制鱼饵', '未使用聚宝诱饵'],
    ['compass', '潮汐罗盘', '当前指针不影响金币'],
    ['bonds', '图鉴羁绊', '尚无金币羁绊'],
    ['aquarium', '奥术水族馆', '尚无展缸金币加成'],
    ['variant', '异色图鉴', '尚未点亮异色图鉴'],
  ];
  const rows = [
    ['耐力与智力', p.endurance, p.intelligence],
    ['天赋与神器', p.fixedMin, p.fixedMax],
    ['转生天赋', p.reincMin, p.reincMax],
    [p.weatherName + '天气', p.weatherMin, p.weatherMax],
    ['金风感知', p.windMin, p.windMax],
  ];
  const sign = n => (n > 0 ? '+' : '') + num(n);
  return h('div', { className: 'arcane-dialog-layer experience-details-backdrop', onMouseDown: onClose },
    h('section', { className: 'experience-details-dialog gold-details', role: 'dialog',
      'aria-modal': true, 'aria-labelledby': 'gold-details-title', onMouseDown: event => event.stopPropagation() },
      h('header', null,
        h('div', null, h('span', null, p.scope + ' · ' + p.weatherName),
          h('h2', { id: 'gold-details-title' }, '金币倍率详情'),
          h('p', null, '每杆直接金币 ', h('strong', { className: 'coins' }, range(p.directGoldMin, p.directGoldMax)))),
        h('button', { ref: close, className: 'weather-details-close', type: 'button', 'aria-label': '关闭金币倍率详情', onClick: onClose },
          h(closeIcon, { 'aria-hidden': true }))),
      h('div', { className: 'experience-details-body' },
        h('table', null,
          h('thead', null, h('tr', null, ...['基础区间', '下限', '上限'].map(label => h('th', { key: label }, label)))),
          h('tbody', null,
            h('tr', null, h('th', { scope: 'row' }, (p.isRift ? '裂隙' : '海域') + ' ×' + num(p.terrain)),
              h('td', null, num(p.baseMin)), h('td', null, num(p.baseMax))),
            ...rows.filter(([, lo, hi]) => lo || hi).map(([name, lo, hi]) =>
              h('tr', { key: name }, h('th', { scope: 'row' }, name), h('td', null, sign(lo)), h('td', null, sign(hi)))),
            h('tr', null, h('th', { scope: 'row' }, '随机取值区间'), h('td', null, num(p.min)), h('td', null, num(p.max))))),
        h('p', { className: 'gold-base-note' }, (p.isRift ? '裂隙基础 ' : '海域基础 ') + range(p.rawMin, p.rawMax)
          + ' × ' + num(p.terrain) + '，取整后再加固定收益。'),
        h('div', { className: 'experience-partition-grid' }, ...groups.map(([key, label, fallback]) => {
          const details = buffs.filter(row => row.buffType === 'gold' && source(row) === key)
            .map(row => row.displayTag + ' ' + sign(row.bonusBasisPoints / 100) + '%');
          return h('article', { key, 'data-sign': p[key] > 1 ? 'positive' : p[key] < 1 ? 'negative' : 'neutral' },
            h('span', null, label), h('strong', null, '×' + num(p[key])),
            h('small', null, details.join(' · ') || fallback));
        })),
        h('div', { className: 'experience-details-total' }, h('span', null, '金币总倍率'), h('strong', null, total)),
        h('footer', null,
          h('strong', null, '每杆从区间内随机取值，乘以总倍率后向下取整。'),
          h('span', null, '同组加成相加，各组倍率相乘。金币宝箱另算，卖鱼收入与鱼饵支出不计入此区间。')))));
}
