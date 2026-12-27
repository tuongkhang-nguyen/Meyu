// Bé dùng từng món đồ như ngoài đời. Bé đi tới món đồ rồi mới dùng.
// en, text: câu nói lúc đó.
// Chỗ đứng: mặc định bé đứng cạnh món đồ (side: -1 trái, 1 phải). seat, stand: bé ngồi hoặc đứng trên món đồ ở phần cao đó,
//   lệch ngang x (tính theo bề rộng món đồ). behind: bé ở phía sau món đồ. floor: đứng ở hàng này trên sàn.
// pose, prop: tư thế và món bé cầm (xem hero-drawing.js). swap: đổi qua lại giữa pose và dáng đứng. pal: chỗ bạn thú đứng so với bé. carry: bé bế món đồ đi theo.
// state: món đồ đổi hình. over: phần che phía trước bé. hide: món đồ rời chỗ cũ. light: bật tắt đèn. dark: trời tối.
// itemAnim, anim: chuyển động của món đồ và của bé. extras: hình phụ, neo theo món đồ (it) hoặc theo bé (me).
const water = { item: 'pouring', cm: 30, grip: [.88, .55], flip: true, turn: 22 }
const drops = { item: 'drops', cm: 24, me: [.62, .16], anim: 'fall' }
const tending = { pose: 'right', prop: water, extras: [drops], itemAnim: 'drink' }
const pick = (item, cm = 12) => ({ pose: 'up', prop: { item, cm, grip: [.5, .92] } })
const stool = { item: 'stool', cm: 30, me: [0, .02], under: true }
const read = { pose: 'hold', prop: { item: 'openbook', cm: 20 } }

export const uses = {
  // Phòng ngủ
  rug: { en: 'I read on the rug.', text: 'Con ngồi trên thảm đọc sách.', stand: .5, x: 0, ...read, pose: 'floor hold' },
  lamp: { en: 'The lamp is on!', text: 'Tách! Con bật đèn, phòng sáng ấm.', off: ['The lamp is off.', 'Tách! Con tắt đèn rồi.'], light: [.5, .28, 30], pose: 'up' },
  bed: { en: 'Good night!', text: 'Con đắp chăn, nhắm mắt ngủ ngon nhé.', sleep: [.24, .36], over: 'cover', dark: true },
  painting: { at: [50, 76], en: 'I like this picture.', text: 'Con đổi sang một bức tranh khác để ngắm.', cycle: ['', '2', '3'], pose: 'up' },
  plant: { en: 'I water the plant.', text: 'Con tưới nước, cây sẽ lớn thêm.', ...tending },
  teddy: { en: 'I hug my teddy bear.', text: 'Con bế gấu bông đi chơi cùng.', carry: true, pose: 'hold', prop: { item: 'teddy', cm: 42 } },
  clock: { at: [70, 77], en: 'What time is it?', clock: true, pose: 'up' },
  desk: { en: 'I draw at my desk.', text: 'Con ngồi vẽ ở bàn học.', behind: true, seat: .4, x: .02, state: 'use', pose: 'sit right', prop: { item: 'pencil', cm: 15, grip: [.5, .6], turn: 25 }, extras: [stool] },
  shelf: { en: 'I read a book.', text: 'Con chọn một quyển sách trên kệ để đọc.', side: -1, ...read },
  // Phòng bếp
  kettle: { side: -1, en: 'Hot! Be careful!', text: 'Ấm nước nóng lắm. Con chờ người lớn rót giúp nhé.', extras: [{ item: 'puff', cm: 14, it: [.42, .8], anim: 'steam' }] },
  cups: { at: [56, 73], en: 'I drink some water.', text: 'Con uống một cốc nước.', pose: 'mouth', prop: { item: 'cup', cm: 11 } },
  cake: { side: 1, gap: 2, en: 'Yummy cake!', text: 'Con ăn một miếng bánh kem.', state: 'cut', pose: 'hold', prop: { item: 'slice', cm: 13 } },
  chair: { en: 'I sit on the chair.', text: 'Con ngồi ngay ngắn trên ghế.', seat: .5, pose: 'sit' },
  cupboard: { at: [39, 74], en: 'Cookies!', text: 'Con mở tủ lấy một chiếc bánh quy.', state: 'open', ...pick('cookie', 11) },
  table: { en: 'I eat an apple.', text: 'Con ngồi vào bàn ăn một quả táo.', behind: true, seat: .46, x: .24, pose: 'sit mouth', prop: { item: 'apple', cm: 11, grip: [.5, .7] }, extras: [stool] },
  stove: { en: 'We cook soup.', text: 'Con khuấy súp cùng người lớn.', state: 'on', side: 1, gap: -4, pose: 'up', prop: { item: 'spoon', cm: 30, grip: [.5, .15], turn: -80 }, anim: 'stir' },
  fridge: { en: 'I want some milk.', text: 'Con mở tủ lạnh lấy hộp sữa, rồi nhớ đóng cửa.', state: 'open', hinge: true, side: 1, gap: 13, pose: 'right', prop: { item: 'milk', cm: 20 } },
  // Phòng chơi
  ball: { en: 'I kick the ball.', text: 'Con đá bóng, bóng lăn đi rồi lăn về.', at: [43, 92.5], pal: [-15, 1], state: 'free', pose: 'kick', swap: true, itemAnim: 'kick' },
  blocks: { en: 'I build a tower.', text: 'Con xếp được một tòa tháp cao.', side: -1, pose: 'floor right', state: 'tower' },
  kite: { at: [42, 88], en: 'I fly my kite.', text: 'Con giữ dây, diều bay lượn trên cao. Con đi đâu diều bay theo đó.', carry: true, pose: 'up', extras: [{ item: 'kite:fly', cm: 118, me: [.246, .6], grip: [.05, .985], anim: 'kite' }] },
  drum: { en: 'Boom, boom!', text: 'Con đánh trống tùng tùng.', behind: true, back: 5, pose: 'drum', prop: { item: 'drumstick', cm: 28, grip: [.5, .85], turn: -160 }, itemAnim: 'beat', anim: 'beat' },
  robot: { en: 'Go, robot, go!', text: 'Con bấm điều khiển, rô bốt bước đi.', side: -1, pose: 'hold', prop: { item: 'remote', cm: 13 }, itemAnim: 'march' },
  beanbag: { en: 'So soft!', text: 'Con ngả lưng trên ghế lười đọc sách.', stand: .3, x: 0, ...read, pose: 'floor hold' },
  train: { en: 'Choo, choo!', text: 'Con ngồi xem tàu hỏa chạy trên đường ray.', hide: true, at: [51, 82], pal: [-15, -1], pose: 'floor', mood: 'happy',
    extras: [{ item: 'track', wide: 190, to: [51, 90], near: .95 }, { item: 'train', cm: 26, to: [51, 88], near: .95, anim: 'ride', layer: 3 }] },
  tent: { en: 'I am in my tent.', text: 'Con ngồi trong lều đọc truyện.', stand: .08, x: 0, ...read, pose: 'floor hold' },
  // Vườn hoa
  pots: { en: 'I water the flowers.', text: 'Con tưới mấy chậu hoa.', ...tending },
  pinwheel: { en: 'Whoosh!', text: 'Con thổi phù một cái, chong chóng quay tít.', side: -1, gap: 4, state: 'stick', extras: [{ item: 'pinwheel:head', cm: 47.8, it: [0, .7125], grip: [.5, .5], anim: 'spin', layer: 1 }], pose: 'mouth' },
  gnome: { en: 'Hello, gnome!', text: 'Con chào chú lùn canh vườn.', pose: 'up' },
  wheelbarrow: { en: 'I push the wheelbarrow.', text: 'Con đẩy xe chở hoa ra vườn.', at: [48, 92.5], pose: 'drum', itemAnim: 'push', anim: 'push' },
  stringlights: { en: 'The lights are on!', text: 'Con bật đèn, cả khu vườn lấp lánh.', off: ['The lights are off.', 'Con tắt đèn dây rồi.'], at: [50, 76], light: [.5, .6, 62], pose: 'up' },
  flowerarch: { en: 'I walk under the arch.', text: 'Con đi qua cổng hoa thơm.', stand: .02, x: 0 },
  // Sân vườn
  sunflower: { en: 'I water the sunflower.', text: 'Con tưới cho hoa hướng dương.', ...tending },
  lantern: { en: 'The light is on!', text: 'Trời tối, con bật đèn vườn.', off: ['The light is off.', 'Con tắt đèn vườn rồi.'], light: [.5, .28, 26], pose: 'up' },
  birdhouse: { en: 'Here you are, birds!', text: 'Con rắc hạt cho chim ăn.', at: [62, 69], pose: 'right', prop: { item: 'crumbs', cm: 9 }, extras: [{ item: 'bird', cm: 14, it: [-.62, .56], anim: 'land', layer: 2 }] },
  bench: { en: 'I sit on the bench.', text: 'Con ngồi nghỉ trên ghế dài.', seat: .42, pose: 'sit' },
  picnic: { en: 'A picnic! Yummy!', text: 'Con ngồi trên thảm ăn bánh mì kẹp.', stand: .42, x: -.16, pose: 'floor mouth', prop: { item: 'sandwich', cm: 10 } },
  pond: { en: 'I feed the fish.', text: 'Con thả thức ăn cho cá.', side: -1, pose: 'right', prop: { item: 'crumbs', cm: 9 }, extras: [{ item: 'fish', cm: 10, it: [-.05, .45], anim: 'splash', layer: 5 }] },
  tree: { en: 'I pick an apple.', text: 'Con hái một quả táo chín.', at: [23, 69], ...pick('apple') },
  swing: { en: 'I am on the swing!', text: 'Con đu xích đu bay lên cao.', state: 'frame', seat: .35, pose: 'sit', pivot: .9, anim: 'swing', extras: [{ item: 'swing:seat', fit: true, anim: 'swing', pivot: .9 }], over: 'ropes' },
  fountain: { en: 'Splash!', text: 'Con đưa tay nghịch nước mát.', at: [26, 89], pose: 'right', extras: [{ item: 'drops', cm: 24, me: [.3, .36], anim: 'fall' }] },
  mushroom: { en: 'Knock, knock!', text: 'Con gõ cửa nhà nấm: cốc, cốc! Chú lùn mở cửa chào con.', at: [93, 85], state: 'open', pose: 'floor right' },
  // Vườn quả
  fruitbasket: { en: 'I carry the fruit.', text: 'Con xách giỏ quả đi khắp vườn.', carry: true, pose: 'hold', prop: { item: 'fruitbasket', cm: 32, grip: [.5, .3] } },
  strawberry: { en: 'I eat a strawberry.', text: 'Con hái một quả dâu, rửa sạch rồi ăn.', pose: 'floor mouth', prop: { item: 'berry', cm: 9 } },
  watermelon: { en: 'Watermelon! Yum!', text: 'Con ăn một miếng dưa hấu mát.', pose: 'hold', prop: { item: 'melon', cm: 14 } },
  pumpkin: { en: 'It is a big pumpkin!', text: 'Con ôm quả bí ngô to về nhà.', carry: true, pose: 'hold', prop: { item: 'pumpkin', cm: 34 } },
  ladder: { en: 'I climb the ladder.', text: 'Con leo hai bậc thang, có người lớn giữ thang cho con.', stand: .3, x: 0, pose: 'up' },
  scarecrow: { en: 'Go away, birds!', text: 'Bù nhìn đuổi chim giữ quả giúp con.', side: -1, mood: 'happy', extras: [{ item: 'bird', cm: 16, it: [.2, .9], anim: 'flee', layer: 40 }] },
  orangetree: { en: 'I pick an orange.', text: 'Con hái một quả cam.', side: 1, gap: -12, ...pick('orange') },
  hammock: { en: 'I rest in the hammock.', text: 'Con ngồi võng đung đưa hóng gió.', seat: .3, x: 0, pose: 'sit', over: 'front', anim: 'breathe' },
  grapes: { en: 'I pick some grapes.', text: 'Con hái một chùm nho.', floor: 66, stand: 0, x: 0, ...pick('grapebunch', 20) },
  // Ao sen
  lilypads: { en: 'Frogs sit on lily pads.', text: 'Ếch thích ngồi nghỉ trên lá sen.', at: [42, 89], pose: 'floor', extras: [{ item: 'frog', cm: 13, it: [-.2, .5], anim: 'hop', layer: 3 }], gap: 3 },
  reeds: { en: 'A butterfly!', text: 'Con ngồi yên ngắm bươm bướm đậu bên cây lau.', side: 1, pose: 'floor', extras: [{ item: 'butterfly', cm: 12, it: [-.4, .95], anim: 'flutter', layer: 60 }] },
  lotus: { en: 'It smells good.', text: 'Con ngửi hoa sen thơm.', side: -1, gap: -1 },
  frog: { en: 'Hop, hop, frog!', text: 'Con ngồi xem chú ếch nhảy.', side: 1, gap: 1, pose: 'floor', itemAnim: 'hop' },
  swan: { en: 'The swan is swimming.', text: 'Con vẫy chào thiên nga đang bơi trên ao.', at: [54, 90], pose: 'up', itemAnim: 'glide' },
  stonelamp: { en: 'The lamp is on!', text: 'Con thắp đèn đá bên ao.', off: ['The lamp is off.', 'Con tắt đèn đá rồi.'], light: [.5, .4, 24], pose: 'up' },
  bridge: { en: 'I am on the bridge.', text: 'Con đứng trên cầu ngắm ao sen.', stand: .52, x: 0, over: '' },
  gazebo: { en: 'It is cool here.', text: 'Con vào nhà chòi ngồi tránh nắng.', stand: .08, x: -.12, pose: 'floor' },
  // Nhà kính
  cactus: { en: 'Ouch! Do not touch!', text: 'Xương rồng có gai. Con chỉ nhìn, không chạm tay.', side: -1, pose: 'floor right', prop: { item: 'lens', cm: 18, grip: [.5, .85] } },
  wateringcan: { en: 'I water the plants.', text: 'Con xách bình tưới đi tưới cây.', carry: true, pose: 'right', prop: { ...water, turn: 0 } },
  bigleaf: { en: 'I spray the leaves.', text: 'Con phun sương cho lá xanh mát.', side: -1, pose: 'right', prop: { item: 'spray', cm: 22, flip: true, grip: [.5, .6] }, itemAnim: 'drink' },
  hangingpot: { en: 'I look up at the flowers.', text: 'Con ngước lên ngắm chậu hoa treo.', at: [57, 82], pose: 'up', itemAnim: 'sway' },
  terrarium: { en: 'A tiny garden!', text: 'Con soi kính lúp ngắm khu vườn tí hon.', side: 1, pose: 'right', prop: { item: 'lens', cm: 18, grip: [.5, .85] } },
  flowershelf: { en: 'I water the flowers.', text: 'Con tưới từng chậu hoa trên kệ.', at: [29, 84], ...tending },
  banana: { en: 'I pick bananas.', text: 'Con hái một nải chuối.', at: [85, 84], ...pick('bananas', 20) },
  eggchair: { en: 'I read in my chair.', text: 'Con cuộn mình trong ghế treo đọc sách.', stand: .2, x: -.02, ...read, pose: 'floor hold', anim: 'breathe' },
  // Phòng tắm
  toothbrush: { at: [75, 80], en: 'I brush my teeth.', text: 'Con chải răng thật sạch.', pose: 'mouth', prop: { item: 'toothbrush1', cm: 5, grip: [.8, .5], turn: 24 }, extras: [{ item: 'foam', cm: 4, me: [-.07, .575], layer: 3 }] },
  duck: { en: 'My yellow duck!', text: 'Con cầm vịt vàng đi chơi.', carry: true, pose: 'hold', prop: { item: 'duck', cm: 16 } },
  shampoo: { at: [44, 90], en: 'So many bubbles!', text: 'Con xoa dầu gội, bọt nổi đầy tay.', pose: 'hold', prop: { item: 'foam', cm: 18 } },
  towel: { en: 'I dry my hands.', text: 'Con lau tay thật khô.', hide: true, pose: 'hold', prop: { item: 'fold', cm: 26 } },
  bathmat: { en: 'I stand on the mat.', text: 'Con đứng lên thảm cho khỏi trơn.', stand: .3, x: 0 },
  sink: { en: 'I wash my hands.', text: 'Con rửa tay với xà phòng.', side: -1, gap: -6.5, state: 'on', pose: 'right', prop: { item: 'foam', cm: 11 } },
  tub: { en: 'I take a bath.', text: 'Con ngâm mình trong bồn đầy bọt.', bath: .9, x: -.06, behind: true, look: { hat: 'none', glasses: 'none', hand: 'none', back: 'none' } },
  // Bãi biển
  starfish: { en: 'Hello, starfish!', text: 'Con ngắm sao biển, rồi để bạn ấy về với biển.', at: [9, 91], pose: 'floor' },
  beachball: { en: 'Catch the ball!', text: 'Con đập bóng bay lên cao.', at: [48, 91], pal: [-15, 2], hide: true, pose: 'up', mood: 'happy', extras: [{ item: 'beachball:free', cm: 32, me: [.33, .61], anim: 'bounce' }] },
  crab: { en: 'The crab walks sideways.', text: 'Bạn cua bò ngang trên cát.', side: 1, gap: 2, itemAnim: 'scuttle' },
  surfboard: { en: 'I can surf!', text: 'Con đứng trên ván lướt sóng cùng người lớn.', hide: true, at: [42, 56], near: .52, mood: 'happy', anim: 'float', extras: [{ item: 'surf', wide: 170, to: [42, 59.5], near: .52, anim: 'float', under: true }] },
  sandcastle: { en: 'I build a sandcastle.', text: 'Con xúc cát xây lâu đài.', side: 1, pose: 'floor right', prop: { item: 'shovel', cm: 34, grip: [.5, .15], flip: true } },
  umbrella: { en: 'I sit in the shade.', text: 'Con ngồi dưới ô cho mát.', stand: .06, x: -.16, pose: 'floor' },
  palm: { en: 'I drink coconut water.', text: 'Con uống nước dừa mát lạnh.', at: [9, 87], pose: 'hold', prop: { item: 'coconut', cm: 20 } },
  boat: { en: 'I sail my boat.', text: 'Con mặc áo phao, lái thuyền ra biển.', aboard: .3, x: -.06, itemAnim: 'float', anim: 'float' },
  lighthouse: { en: 'The light helps boats.', text: 'Hải đăng sáng lên chỉ đường cho tàu thuyền.', off: ['The light is off.', 'Hải đăng tắt đèn rồi.'], at: [56, 74], light: [.5, .16, 22], pose: 'up' },
}

// Bé tưới luống hoa trong Vườn hoa.
export const flowerBed = { en: 'I water the flowers.', text: 'Con tưới nước cho luống hoa.', ...tending }
