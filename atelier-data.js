/* RévisSTL · Atelier scientifique — 学科与订单数据
 * 灵感：Game-Anything README_zh.md 的「🧬 生命科学与医学」「🧪 化学与材料科学」
 * 玩法参照《一个原子都不浪费》(reaction)：配平 → 投料 → 点火 → 精准交付。
 * 所有化学式与知识节点对齐 Terminale STL Biochimie-biologie-biotechnologies。
 */
window.ATELIER_DATA = (function () {
  const disciplines = [
    {
      id: 'bio',
      icon: '🧬',
      name: '生命科学与医学',
      fr: 'Sciences du vivant & médecine',
      accent: '#2f7d5b',
      soft: '#e5f2ea',
      desc: 'ATP、光合作用、发酵、肽键、酶促反应、尿素循环',
      descFr: 'ATP, photosynthèse, fermentation, liaison peptidique, enzymologie, urée',
    },
    {
      id: 'chimie',
      icon: '🧪',
      name: '化学与材料科学',
      fr: 'Chimie & science des matériaux',
      accent: '#b45309',
      soft: '#fef0de',
      desc: '氧化镁、合成氨、石灰石、酸碱中和、金属腐蚀',
      descFr: 'MgO, synthèse de l’ammoniac, calcaire, neutralisation, corrosion',
    },
  ];

  /* 化学方程式的每一项：sym 显示式、name 中文、fr 法语、tint 瓶子/配料色 */
  const orders = [
    // ---------- 🧪 化学与材料科学 ----------
    {
      id: 'mgo', discipline: 'chimie', chapterId: 'stl-s1.1', videoKey: 'chi-cinetique',
      title: { zh: '氧化镁合成', fr: 'Synthèse de l’oxyde de magnésium' },
      client: {
        zh: '给面包师做 {n} mol 氧化镁 (MgO)。第一炉要放几勺原料？',
        fr: 'Le boulanger veut {n} mol d’oxyde de magnésium (MgO). Combien de doses ?',
      },
      left: [
        { sym: 'Mg', name: '镁粉', fr: 'magnésium', tint: '#c8d3dc' },
        { sym: 'O₂', name: '氧气', fr: 'dioxygène', tint: '#9ec9e8' },
      ],
      right: [{ sym: 'MgO', name: '氧化镁', fr: 'oxyde de magnésium', tint: '#f4e7c8' }],
      balanced: [2, 1, 2],
      hint: {
        zh: '先点方程板上方的圆形数字槽配平：镁和氧气按 2 : 1 反应。',
        fr: 'Ajuste les coefficients : le magnésium et le dioxygène réagissent dans un rapport 2 : 1.',
      },
      explain: {
        zh: '2 Mg + O₂ → 2 MgO：2 mol 镁与 1 mol 氧气恰好化合成 2 mol 氧化镁，一个原子都不浪费。',
        fr: '2 Mg + O₂ → 2 MgO : 2 mol de Mg et 1 mol de O₂ donnent exactement 2 mol de MgO.',
      },
      tag: { zh: '化学计量 · 配平', fr: 'Stœchiométrie · équilibrage' },
    },
    {
      id: 'h2o', discipline: 'chimie', chapterId: 'stl-s1.2', videoKey: 'chi-cinetique',
      title: { zh: '水的合成', fr: 'Synthèse de l’eau' },
      client: {
        zh: '实验室需要 {n} mol 水 (H₂O)，用氢气和氧气刚好合成。',
        fr: 'Le laboratoire demande {n} mol d’eau (H₂O) : compose-la avec H₂ et O₂.',
      },
      left: [
        { sym: 'H₂', name: '氢气', fr: 'dihydrogène', tint: '#dcebf7' },
        { sym: 'O₂', name: '氧气', fr: 'dioxygène', tint: '#9ec9e8' },
      ],
      right: [{ sym: 'H₂O', name: '水', fr: 'eau', tint: '#a9d9ee' }],
      balanced: [2, 1, 2],
      hint: {
        zh: '2 份氢气配 1 份氧气，才能生成 2 份水，氢原子和氧原子都守恒。',
        fr: '2 volumes de H₂ pour 1 de O₂ donnent 2 mol d’eau : les atomes sont conservés.',
      },
      explain: {
        zh: '2 H₂ + O₂ → 2 H₂O：氢气与氧气的物质的量之比是 2 : 1。',
        fr: '2 H₂ + O₂ → 2 H₂O : le rapport molaire H₂ : O₂ vaut 2 : 1.',
      },
      tag: { zh: '守恒定律', fr: 'Conservation de la matière' },
    },
    {
      id: 'nh3', discipline: 'chimie', chapterId: 'stl-s1.3', videoKey: 'chi-equilibres',
      title: { zh: '哈伯法合成氨', fr: 'Synthèse de l’ammoniac (Haber)' },
      client: {
        zh: '化肥厂订购 {n} mol 氨 (NH₃)，调控氮气与氢气的比例。',
        fr: 'L’usine d’engrais commande {n} mol d’ammoniac (NH₃).',
      },
      left: [
        { sym: 'N₂', name: '氮气', fr: 'diazote', tint: '#d6dce6' },
        { sym: 'H₂', name: '氢气', fr: 'dihydrogène', tint: '#dcebf7' },
      ],
      right: [{ sym: 'NH₃', name: '氨', fr: 'ammoniac', tint: '#f3e5c2' }],
      balanced: [1, 3, 2],
      hint: {
        zh: '1 个 N₂ 分子带 2 个氮原子，需要 3 个 H₂ 才能配出 2 个 NH₃。',
        fr: '1 N₂ + 3 H₂ → 2 NH₃ : un diazote fournit deux atomes d’azote.',
      },
      explain: {
        zh: 'N₂ + 3 H₂ → 2 NH₃：氮气是限量试剂时，每 1 mol N₂ 需 3 mol H₂。',
        fr: 'N₂ + 3 H₂ → 2 NH₃ : 1 mol de N₂ consomme 3 mol de H₂.',
      },
      tag: { zh: '限量试剂', fr: 'Réactif limitant' },
    },
    {
      id: 'cao', discipline: 'chimie', chapterId: 'stl-s1.4', videoKey: 'chi-equilibres',
      title: { zh: '石灰石煅烧', fr: 'Calcination du calcaire' },
      client: {
        zh: '水泥窑要 {n} mol 生石灰 (CaO)，把石灰石加热分解。',
        fr: 'Le four à ciment demande {n} mol de chaux vive (CaO).',
      },
      left: [{ sym: 'CaCO₃', name: '碳酸钙', fr: 'carbonate de calcium', tint: '#e7e2d5' }],
      right: [
        { sym: 'CaO', name: '生石灰', fr: 'chaux vive', tint: '#f4ebd7' },
        { sym: 'CO₂', name: '二氧化碳', fr: 'dioxyde de carbone', tint: '#cbd7dc' },
      ],
      balanced: [1, 1, 1],
      hint: {
        zh: '这是分解反应：1 mol 碳酸钙锻烧后给出 1 mol CaO 和 1 mol CO₂。',
        fr: 'Réaction de décomposition : 1 mol de CaCO₃ donne 1 mol de CaO et 1 mol de CO₂.',
      },
      explain: {
        zh: 'CaCO₃ → CaO + CO₂：质量守恒，1 mol 石灰石恰好得到 1 mol 生石灰。',
        fr: 'CaCO₃ → CaO + CO₂ : 1 mol de calcaire donne exactement 1 mol de chaux vive.',
      },
      tag: { zh: '分解反应 · 材料', fr: 'Décomposition · matériaux' },
    },
    {
      id: 'nacl', discipline: 'chimie', chapterId: 'stl-s1.5', videoKey: 'chi-acides',
      title: { zh: '酸碱中和', fr: 'Neutralisation acide-base' },
      client: {
        zh: '滴定台需要 {n} mol 食盐 (NaCl)，用盐酸和氢氧化钠中和。',
        fr: 'Le poste de titrage veut {n} mol de chlorure de sodium (NaCl).',
      },
      left: [
        { sym: 'HCl', name: '盐酸', fr: 'acide chlorhydrique', tint: '#f5d6c6' },
        { sym: 'NaOH', name: '氢氧化钠', fr: 'hydroxyde de sodium', tint: '#d6e6cf' },
      ],
      right: [
        { sym: 'NaCl', name: '氯化钠', fr: 'chlorure de sodium', tint: '#f3eee3' },
        { sym: 'H₂O', name: '水', fr: 'eau', tint: '#a9d9ee' },
      ],
      balanced: [1, 1, 1, 1],
      hint: {
        zh: '强酸与强碱 1 : 1 中和，生成 1 mol 盐和 1 mol 水。',
        fr: 'Acide fort et base forte réagissent 1 : 1 pour former 1 mol de sel et 1 mol d’eau.',
      },
      explain: {
        zh: 'HCl + NaOH → NaCl + H₂O：H⁺ + OH⁻ → H₂O 是中和反应的本质。',
        fr: 'HCl + NaOH → NaCl + H₂O : l’essentiel est H⁺ + OH⁻ → H₂O.',
      },
      tag: { zh: '滴定 · pH', fr: 'Titrage · pH' },
    },
    {
      id: 'fe2o3', discipline: 'chimie', chapterId: 'stl-s1.6', videoKey: 'chi-redox',
      title: { zh: '铁的氧化腐蚀', fr: 'Corrosion du fer' },
      client: {
        zh: '材料室制备 {n} mol 三氧化二铁 (Fe₂O₃) 做防锈对照。',
        fr: 'Le laboratoire prépare {n} mol d’oxyde de fer(III) (Fe₂O₃).',
      },
      left: [
        { sym: 'Fe', name: '铁粉', fr: 'fer', tint: '#b9bec5' },
        { sym: 'O₂', name: '氧气', fr: 'dioxygène', tint: '#9ec9e8' },
      ],
      right: [{ sym: 'Fe₂O₃', name: '氧化铁', fr: 'oxyde de fer', tint: '#d99a76' }],
      balanced: [4, 3, 2],
      hint: {
        zh: '先配氧：3 个 O₂ 提供 6 个氧原子，正好给 2 个 Fe₂O₃，再配 4 个 Fe。',
        fr: '3 O₂ fournissent 6 atomes d’oxygène pour 2 Fe₂O₃ ; il faut alors 4 Fe.',
      },
      explain: {
        zh: '4 Fe + 3 O₂ → 2 Fe₂O₃：铁锈的主要成分，系数的最小公倍法是 6 个氧原子。',
        fr: '4 Fe + 3 O₂ → 2 Fe₂O₃ : les coefficients minimaux sont 4, 3 et 2.',
      },
      tag: { zh: '氧化还原 · 腐蚀', fr: 'Oxydoréduction · corrosion' },
    },

    // ---------- 🧬 生命科学与医学 ----------
    {
      id: 'atp', discipline: 'bio', chapterId: 'stl-s1.1',
      title: { zh: 'ATP 水解供能', fr: 'Hydrolyse de l’ATP' },
      client: {
        zh: '肌肉实验要 {n} mol ADP，让 ATP 水解供能，别多耗一分能量。',
        fr: 'L’expérience musculaire demande {n} mol d’ADP par hydrolyse de l’ATP.',
      },
      left: [
        { sym: 'ATP', name: '三磷酸腺苷', fr: 'ATP', tint: '#f4d98b' },
        { sym: 'H₂O', name: '水', fr: 'eau', tint: '#a9d9ee' },
      ],
      right: [
        { sym: 'ADP', name: '二磷酸腺苷', fr: 'ADP', tint: '#e9c2a8' },
        { sym: 'Pi', name: '无机磷酸', fr: 'phosphate inorganique', tint: '#d5e4cf' },
      ],
      balanced: [1, 1, 1, 1],
      hint: {
        zh: '1 分子 ATP 加 1 分子水 → 1 分子 ADP + 1 个磷酸 (Pi) + 能量。',
        fr: '1 ATP + 1 H₂O → 1 ADP + 1 Pi + énergie.',
      },
      explain: {
        zh: 'ATP + H₂O → ADP + Pi + 能量：断裂末端高能磷酸键，是细胞的直接能源。',
        fr: 'ATP + H₂O → ADP + Pi + énergie : la cellule utilise l’ATP comme source directe d’énergie.',
      },
      tag: { zh: '细胞代谢 · ATP', fr: 'Métabolisme · ATP' },
    },
    {
      id: 'photo', discipline: 'bio', chapterId: 'stl-s2.1',
      title: { zh: '光合作用', fr: 'Photosynthèse' },
      client: {
        zh: '温室要 {n} mol 葡萄糖 (C₆H₁₂O₆)，用 CO₂ 和水合成。',
        fr: 'La serre demande {n} mol de glucose (C₆H₁₂O₆) par photosynthèse.',
      },
      left: [
        { sym: 'CO₂', name: '二氧化碳', fr: 'dioxyde de carbone', tint: '#cbd7dc' },
        { sym: 'H₂O', name: '水', fr: 'eau', tint: '#a9d9ee' },
      ],
      right: [
        { sym: 'C₆H₁₂O₆', name: '葡萄糖', fr: 'glucose', tint: '#f4dfab' },
        { sym: 'O₂', name: '氧气', fr: 'dioxygène', tint: '#9ec9e8' },
      ],
      balanced: [6, 6, 1, 6],
      hint: {
        zh: '葡萄糖有 6 个碳：先给 6 CO₂，再配 6 H₂O 和 6 O₂。',
        fr: 'Le glucose contient 6 carbones : 6 CO₂ + 6 H₂O → 1 C₆H₁₂O₆ + 6 O₂.',
      },
      explain: {
        zh: '6 CO₂ + 6 H₂O → C₆H₁₂O₆ + 6 O₂：叶绿体把光能储存在有机物中。',
        fr: '6 CO₂ + 6 H₂O → C₆H₁₂O₆ + 6 O₂ : les chloroplastes stockent l’énergie lumineuse.',
      },
      tag: { zh: '自养营养 · 叶绿体', fr: 'Nutrition autotrophe' },
    },
    {
      id: 'ferment', discipline: 'bio', chapterId: 'stl-s2.2',
      title: { zh: '乳酸发酵', fr: 'Fermentation lactique' },
      client: {
        zh: '酸奶车间需要 {n} mol 乳酸 (C₃H₆O₃)，用葡萄糖无氧发酵。',
        fr: 'La laiterie veut {n} mol d’acide lactique (C₃H₆O₃) par fermentation.',
      },
      left: [{ sym: 'C₆H₁₂O₆', name: '葡萄糖', fr: 'glucose', tint: '#f4dfab' }],
      right: [{ sym: 'C₃H₆O₃', name: '乳酸', fr: 'acide lactique', tint: '#f2e3cd' }],
      balanced: [1, 2],
      hint: {
        zh: '1 分子葡萄糖 (6 C) 裂解成 2 分子乳酸 (各 3 C)，不消耗氧气。',
        fr: '1 glucose (6 C) donne 2 molécules d’acide lactique (3 C chacune), sans O₂.',
      },
      explain: {
        zh: 'C₆H₁₂O₆ → 2 C₃H₆O₃：无氧条件下再生 NAD⁺，肌肉疲劳与酸奶都来自这条途径。',
        fr: 'C₆H₁₂O₆ → 2 C₃H₆O₃ : voie anaérobie qui régénère le NAD⁺.',
      },
      tag: { zh: '无氧代谢', fr: 'Métabolisme anaérobie' },
    },
    {
      id: 'peptide', discipline: 'bio', chapterId: 'stl-s3.1',
      title: { zh: '肽键缩合', fr: 'Condensation peptidique' },
      client: {
        zh: '蛋白实验要 {n} mol 二肽，让两分子甘氨酸缩合脱水。',
        fr: 'Le laboratoire demande {n} mol de dipeptide par condensation de glycine.',
      },
      left: [{ sym: 'Gly', name: '甘氨酸', fr: 'glycine', tint: '#efe3cf' }],
      right: [
        { sym: 'Gly–Gly', name: '二肽', fr: 'dipeptide', tint: '#dfd1be' },
        { sym: 'H₂O', name: '水', fr: 'eau', tint: '#a9d9ee' },
      ],
      balanced: [2, 1, 1],
      hint: {
        zh: '2 分子氨基酸脱去 1 分子水形成 1 个肽键：2 Gly → Gly–Gly + H₂O。',
        fr: '2 acides aminés − 1 H₂O = 1 liaison peptidique : 2 Gly → Gly–Gly + H₂O.',
      },
      explain: {
        zh: '2 Gly → Gly–Gly + H₂O：核糖体上的缩合反应把氨基酸连成多肽链。',
        fr: '2 Gly → Gly–Gly + H₂O : la condensation forme la liaison peptidique.',
      },
      tag: { zh: '蛋白质合成', fr: 'Synthèse protéique' },
    },
    {
      id: 'catalase', discipline: 'bio', chapterId: 'stl-s4.1',
      title: { zh: '过氧化氢酶分解', fr: 'Action de la catalase' },
      client: {
        zh: '医院消毒要 {n} mol 氧气 (O₂)，用过氧化氢酶分解 H₂O₂。',
        fr: 'L’hôpital veut {n} mol de dioxygène (O₂) par action de la catalase.',
      },
      left: [{ sym: 'H₂O₂', name: '过氧化氢', fr: 'peroxyde d’hydrogène', tint: '#dcebf7' }],
      right: [
        { sym: 'H₂O', name: '水', fr: 'eau', tint: '#a9d9ee' },
        { sym: 'O₂', name: '氧气', fr: 'dioxygène', tint: '#9ec9e8' },
      ],
      balanced: [2, 2, 1],
      hint: {
        zh: '2 分子 H₂O₂ 生成 2 分子水和 1 分子 O₂，酶只是加快速度不被消耗。',
        fr: '2 H₂O₂ → 2 H₂O + O₂ : l’enzyme accélère la réaction sans être consommée.',
      },
      explain: {
        zh: '2 H₂O₂ → 2 H₂O + O₂：过氧化氢酶是催化效率最高的酶之一，用于伤口消毒。',
        fr: '2 H₂O₂ → 2 H₂O + O₂ : la catalase catalyse la détoxification du peroxyde.',
      },
      tag: { zh: '酶动力学', fr: 'Cinétique enzymatique' },
    },
    {
      id: 'urea', discipline: 'bio', chapterId: 'stl-s3.2',
      title: { zh: '尿素生成', fr: 'Synthèse de l’urée' },
      client: {
        zh: '肝脏代谢实验要 {n} mol 尿素 [CO(NH₂)₂]，处理有毒的氨。',
        fr: 'Le foie doit produire {n} mol d’urée [CO(NH₂)₂] pour détoxifier l’ammoniac.',
      },
      left: [
        { sym: 'NH₃', name: '氨', fr: 'ammoniac', tint: '#f3e5c2' },
        { sym: 'CO₂', name: '二氧化碳', fr: 'dioxyde de carbone', tint: '#cbd7dc' },
      ],
      right: [
        { sym: 'CO(NH₂)₂', name: '尿素', fr: 'urée', tint: '#f2e7d2' },
        { sym: 'H₂O', name: '水', fr: 'eau', tint: '#a9d9ee' },
      ],
      balanced: [2, 1, 1, 1],
      hint: {
        zh: '尿素含 2 个氮原子：用 2 NH₃ 配 1 CO₂，脱去 1 分子水。',
        fr: 'L’urée contient 2 atomes d’azote : 2 NH₃ + CO₂ → CO(NH₂)₂ + H₂O.',
      },
      explain: {
        zh: '2 NH₃ + CO₂ → CO(NH₂)₂ + H₂O：肝脏把神经毒性的氨转化为可排泄的尿素。',
        fr: '2 NH₃ + CO₂ → CO(NH₂)₂ + H₂O : le foie convertit l’ammoniac toxique en urée.',
      },
      tag: { zh: '含氮代谢 · 肝脏', fr: 'Métabolisme azoté · foie' },
    },
  ];

  return { disciplines, orders };
})();
