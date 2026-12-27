import { drawing } from './drawings.js'
import { widthOf } from './scale.js'

// Nơi sống của từng con thú, giống ngoài đời. cm: chiều cao của thú khi ngồi. Mèo, cún và thỏ là thú nuôi nên đi chơi cùng bé được.
// Cáo, chim cánh cụt và gấu trúc sống ở thiên nhiên, bé tới thăm các bạn.
// me: bé đứng ở đâu, zoom: bề rộng hình bé (càng lớn thì nhìn càng gần). pet: chỗ thú hay ngồi.
// Mỗi hoạt động: [mã, tiếng Anh, tiếng Việt, hình, [x, y], cm, cách thú dùng]. Cách dùng viết giống uses.js, thêm lie: thú nằm,
// path: đường trượt trên món đồ, mỗi điểm [ngang, dọc, độ xoay] theo phần của hình.
const homes = {
  cat: { name: 'Nhà của mèo', en: 'The cat lives in a house.', move: 'walk', cm: 46, zoom: 34, me: [12, 97], pet: [32, 94], floor: 74, acts: [
    ['bowl', 'cat food', 'bát hạt', 'catbowl', [84, 98], 13, { en: 'The cat is eating.', text: 'Mèo ăn hạt, nhai rau ráu.', side: -1, gap: -4, itemFront: true, anim: 'nibble' }],
    ['tree', 'cat tree', 'trụ leo', 'cattree', [82, 82], 130, { en: 'The cat is up high.', text: 'Mèo thích ngồi trên cao nhìn xuống.', stand: .77, x: .21, mood: '' }],
    ['bed', 'cat bed', 'ổ ngủ', 'catbed', [57, 84], 24, { en: 'The cat is sleeping.', text: 'Mèo cuộn tròn ngủ trong ổ ấm.', stand: .34, x: 0, lie: true, over: 'front' }],
    ['yarn', 'yarn', 'cuộn len', 'yarn', [45, 97], 13, { en: 'The cat is playing.', text: 'Mèo vờn cuộn len lăn qua lăn lại.', at: [39, 95.5], flip: true, itemFront: true, itemAnim: 'bat', anim: 'chase' }],
    ['brush', 'brush', 'chải lông', 'brush', null, 12, { en: 'The cat likes it. Purr!', text: 'Con chải lông, mèo kêu rừ rừ.', groom: true }],
  ] },
  dog: { name: 'Sân của cún', en: 'The dog lives in the yard.', move: 'walk', cm: 58, zoom: 31, me: [11, 96], pet: [46, 94], outdoor: true, floor: 64, acts: [
    ['bowl', 'dog food', 'bát cơm', 'dogbowl', [56, 98], 16, { en: 'The dog is eating.', text: 'Cún ăn ngon lành, đuôi vẫy tít.', side: 1, gap: -5, itemFront: true, anim: 'nibble' }],
    ['kennel', 'dog house', 'nhà gỗ', 'kennel', [78, 80], 118, { en: 'The dog is in its house.', text: 'Cún nằm ngủ trong nhà gỗ, canh sân cho con.', stand: .05, x: 0, lie: true, over: 'front', shrink: .8 }],
    ['ball', 'ball', 'ném bóng', 'ball', [35, 80], 16, { en: 'Go and get it!', text: 'Con ném bóng, cún chạy đi nhặt về.', fetch: true }],
    ['bone', 'bone', 'khúc xương', 'bone', [73, 98], 10, { en: 'The dog likes the bone.', text: 'Cún gặm xương cho chắc răng.', side: 0, itemFront: true, lie: true, awake: true, anim: 'nibble' }],
    ['hole', 'hole', 'đào hố', 'hole', [91, 98], 20, { en: 'The dog is digging.', text: 'Cún đào đất giấu đồ chơi.', side: -1, gap: -3, anim: 'dig' }],
  ] },
  bunny: { name: 'Đồng cỏ của thỏ', en: 'The rabbit lives in a burrow.', move: 'hop', cm: 42, zoom: 34, me: [12, 97], pet: [47, 94], outdoor: true, floor: 64, acts: [
    ['hay', 'hay', 'cỏ khô', 'hay', [29, 80], 32, { en: 'The rabbit eats hay.', text: 'Thỏ ăn cỏ khô mỗi ngày để mài răng.', side: 1, gap: -4, anim: 'nibble' }],
    ['carrots', 'carrots', 'luống cà rốt', 'carrots', [84, 98], 30, { en: 'Crunch, crunch!', text: 'Thỏ gặm cà rốt. Cà rốt ngọt nên chỉ ăn chút xíu thôi.', side: -1, gap: -3, anim: 'nibble', extras: [{ item: 'carrot', cm: 12, me: [.24, .06], layer: 3 }] }],
    ['burrow', 'burrow', 'hang thỏ', 'burrow', [80, 77], 66, { en: 'The rabbit is in the burrow.', text: 'Thỏ chui vào hang ngủ cho an toàn.', stand: .03, x: -.03, lie: true, over: 'front', shrink: .8 }],
    ['tunnel', 'log', 'khúc gỗ rỗng', 'tunnel', [54, 80], 34, { en: 'The rabbit hops up.', text: 'Thỏ nhảy lên khúc gỗ nhìn quanh.', stand: .86, x: .1 }],
    ['brush', 'brush', 'chải lông', 'brush', null, 12, { en: 'So soft!', text: 'Con vuốt lông thỏ thật nhẹ tay.', groom: true }],
  ] },
  fox: { name: 'Rừng của cáo', en: 'The fox lives in the forest.', move: 'walk', cm: 52, zoom: 30, me: [10, 96], pet: [47, 94], outdoor: true, floor: 66, acts: [
    ['berries', 'berries', 'bụi quả mọng', 'berries', [30, 80], 66, { en: 'The fox eats berries.', text: 'Cáo tìm quả mọng trong bụi cây.', side: 1, gap: -5, anim: 'nibble', extras: [{ item: 'berry', cm: 6, me: [-.24, .06], layer: 3 }] }],
    ['den', 'den', 'hang cáo', 'den', [80, 79], 135, { en: 'The fox is in its den.', text: 'Cáo cuộn đuôi ngủ trong hang dưới gốc cây.', stand: .05, x: 0, lie: true, over: 'front', shrink: .9 }],
    ['log', 'log', 'thân cây đổ', 'log', [56, 78], 36, { en: 'The fox jumps on the log.', text: 'Cáo nhảy lên thân cây đổ, vểnh tai nghe ngóng.', stand: .8, x: .05 }],
    ['leaves', 'leaves', 'đống lá', 'leaves', [82, 98], 24, { en: 'The fox jumps in the leaves!', text: 'Cáo lao vào đống lá tìm đồ chơi.', stand: .1, x: 0, itemFront: true, anim: 'pounce', itemAnim: 'rustle' }],
  ] },
  penguin: { name: 'Bờ băng của cánh cụt', en: 'The penguin lives on the ice.', move: 'waddle', cm: 72, zoom: 25, me: [10, 95], pet: [44, 92], outdoor: true, floor: 66, look: { top: 'hoodie', bottom: 'joggers', shoes: 'boots', hat: 'beanie' }, acts: [
    ['swim', 'sea', 'xuống biển bơi', 'sea', [76, 98], 60, { en: 'The penguin is swimming.', text: 'Cánh cụt không bay được nhưng bơi rất giỏi.', stand: .1, x: 0, clip: 34, over: 'front', anim: 'float' }],
    ['fish', 'fish', 'cá', 'fishes', [27, 86], 16, { en: 'The penguin eats fish.', text: 'Cánh cụt ăn cá tươi bắt từ biển.', side: 1, gap: -3, itemFront: true, anim: 'nibble' }],
    ['slide', 'ice hill', 'dốc băng', 'icehill', [74, 74], 165, { en: 'Whee! Slide down!', text: 'Cánh cụt trượt bụng xuống dốc băng.', path: [[.47, .28, 62], [.5, .42, 66], [.56, .58, 52], [.64, .72, 40], [.74, .84, 24], [.82, .92, 0]], flip: true, lie: true, awake: true, anim: 'slide' }],
    ['nest', 'nest', 'tổ đá cuội', 'pebbles', [36, 75], 20, { en: 'A nest of stones.', text: 'Cánh cụt xếp đá cuội làm tổ rồi nằm nghỉ.', stand: .5, x: 0, lie: true }],
  ] },
  panda: { name: 'Rừng trúc của gấu trúc', en: 'The panda lives in the bamboo forest.', move: 'walk', cm: 84, zoom: 25, me: [9, 96], pet: [80, 95], outdoor: true, floor: 66, acts: [
    ['bamboo', 'bamboo', 'cây trúc', 'bamboo', [28, 80], 230, { en: 'The panda eats bamboo.', text: 'Gấu trúc ăn trúc gần như cả ngày.', side: 1, gap: -6, anim: 'nibble', extras: [{ item: 'stalk', cm: 52, me: [.2, .06], layer: 3 }] }],
    ['pine', 'tree', 'leo cây', 'pine', [84, 78], 250, { en: 'The panda climbs the tree.', text: 'Gấu trúc leo cây rất khéo rồi ngồi trên cành.', stand: .66, x: -.26 }],
    ['rock', 'rock', 'tảng đá', 'rock', [62, 80], 48, { en: 'The panda is sleeping.', text: 'Ăn no, gấu trúc nằm ngủ trên tảng đá mát.', stand: .62, x: 0, lie: true }],
    ['roll', 'hill', 'lăn xuống dốc', 'slope', [43, 97], 44, { en: 'Roll, panda, roll!', text: 'Gấu trúc lăn tròn xuống dốc cỏ.', path: [[.8, .2, 720], [.68, .28, 600], [.5, .54, 420], [.26, .82, 210], [.06, .96, 60], [-.06, 1, 0]], anim: 'tumble' }],
  ] },
}

export const petHomes = Object.fromEntries(Object.entries(homes).map(([pet, home]) => [pet, { ...home, pet, home: home.pet,
  acts: home.acts.map(([id, en, vi, art, at, cm, use]) => ({ id: 'home:' + pet + ':' + id, en, vi, art, use, price: 0, act: true, cm,
    at: at && [...at, widthOf({ cm }, drawing({ item: art }).ratio, home.zoom, nearOf(home, at[1]))] })) }]))

export const petSizes = Object.fromEntries(Object.entries(homes).map(([pet, { cm }]) => [pet, cm]))
export const canFollow = pet => ['cat', 'dog', 'bunny'].includes(pet)

// Nơi sống của thú được nhìn gần nên xa gần chênh nhau ít hơn.
export function nearOf(home, y) {
  return Math.max(.72, Math.min(1.02, .72 + (y - 62) / 34 * .28))
}
