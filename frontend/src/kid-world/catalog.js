import { thingRatio } from './drawings.js'
import { petHomes } from './pet-homes.js'
import { depth, widthOf } from './scale.js'
import { uses } from './uses.js'

// Mọi giá trong Không gian của bé nằm ở file này. Mốc ước tính: khoảng 40 sao mỗi buổi (2 trò 10 câu).

// [mã, tiếng Anh, tiếng Việt, giá]
const wardrobe = {
  hair: [
    ['pony', 'ponytail', 'tóc đuôi ngựa', 0], ['short', 'short hair', 'tóc ngắn', 20], ['bob', 'bob', 'tóc bob', 20],
    ['long', 'long hair', 'tóc dài', 30], ['buns', 'buns', 'hai búi', 30], ['braids', 'braids', 'tóc tết', 30],
    ['curly', 'curly hair', 'tóc xoăn', 30], ['spiky', 'spiky hair', 'tóc dựng', 30],
    ['crew', 'crew cut', 'tóc húi cua', 20], ['bowl', 'bowl cut', 'tóc úp nồi', 20], ['quiff', 'quiff', 'tóc vuốt cao', 30],
    ['twintails', 'two ponytails', 'tóc hai đuôi', 30], ['topbun', 'top bun', 'tóc búi cao', 30], ['lowbuns', 'low buns', 'hai búi thấp', 30],
    ['sidebraid', 'side braid', 'tóc tết một bên', 40], ['wavy', 'wavy hair', 'tóc dài gợn sóng', 40],
    ['part', 'side part', 'tóc rẽ ngôi', 20], ['messy', 'messy hair', 'tóc rối', 30], ['fade', 'fade', 'tóc cạo hai bên', 30], ['mohawk', 'mohawk', 'tóc mào gà', 50],
    ['curtain', 'middle part', 'tóc hai mái', 30], ['afro', 'afro', 'tóc xù bông', 50],
  ],
  hairColor: [
    ['#3a2a2a', 'black', 'đen', 0], ['#8a5636', 'brown', 'nâu', 10], ['#e3ad4f', 'yellow', 'vàng', 20],
    ['#d0603a', 'orange', 'cam', 20], ['#e58fb0', 'pink', 'hồng', 30], ['#5b8ed6', 'blue', 'xanh dương', 30],
    ['#8f74d1', 'purple', 'tím', 30], ['#4fb39a', 'green', 'xanh lá', 30],
    ['#5c3a2e', 'dark brown', 'nâu đậm', 10], ['#f1d9a0', 'blond', 'vàng nhạt', 20], ['#8e2f3c', 'dark red', 'đỏ rượu', 20],
    ['#2f3e6b', 'navy', 'xanh đen', 20], ['#a9b1bd', 'silver', 'bạc', 30], ['#8ed6c4', 'mint', 'bạc hà', 30],
  ],
  top: [
    ['tee', 'T-shirt', 'áo thun', 0], ['stripe', 'striped shirt', 'áo kẻ', 20],
    ['star', 'star shirt', 'áo ngôi sao', 20], ['hoodie', 'hoodie', 'áo có mũ', 30],
    ['overall', 'overalls', 'quần yếm', 40], ['rain', 'raincoat', 'áo mưa', 40], ['dress', 'dress', 'váy liền', 50],
    ['hero', 'superhero', 'siêu anh hùng', 80], ['princess', 'princess', 'công chúa', 100],
    ['astro', 'astronaut', 'phi hành gia', 120],
    ['polo', 'polo shirt', 'áo có cổ', 20], ['check', 'checked shirt', 'áo ca rô', 20], ['jersey', 'football shirt', 'áo bóng đá', 30],
    ['sweater', 'sweater', 'áo len', 30], ['pyjama', 'pyjamas', 'áo ngủ', 30], ['sailor', 'sailor shirt', 'áo thủy thủ', 40],
    ['denim', 'denim jacket', 'áo khoác bò', 40], ['sundress', 'summer dress', 'váy mùa hè', 50], ['tux', 'suit', 'áo vét', 60],
    ['chef', 'chef', 'áo đầu bếp', 60], ['doctor', 'doctor', 'áo bác sĩ', 60], ['fire', 'firefighter', 'áo lính cứu hỏa', 80],
    ['aodai', 'ao dai', 'áo dài', 80], ['ninja', 'ninja', 'áo ninja', 80], ['fairy', 'fairy', 'váy tiên', 100],
  ],
  bottom: [
    ['shorts', 'shorts', 'quần ngắn', 0], ['jeans', 'jeans', 'quần bò', 20],
    ['joggers', 'joggers', 'quần thể thao', 20], ['cargo', 'cargo pants', 'quần túi hộp', 20],
    ['skirt', 'skirt', 'chân váy', 20], ['tutu', 'tutu', 'váy múa', 40],
    ['sport', 'sports shorts', 'quần đùi thể thao', 20], ['track', 'track pants', 'quần sọc bên', 20], ['wide', 'wide trousers', 'quần ống rộng', 30],
    ['slacks', 'smart trousers', 'quần tây', 30], ['check', 'checked trousers', 'quần ca rô', 30], ['stars', 'star trousers', 'quần ngôi sao', 40],
    ['pleat', 'school skirt', 'váy xếp ly', 30], ['maxi', 'long skirt', 'váy dài', 40],
  ],
  shoes: [
    ['sneaker', 'sneakers', 'giày thể thao', 0], ['boots', 'boots', 'bốt', 20], ['rain', 'rain boots', 'ủng', 20],
    ['star', 'star shoes', 'giày ngôi sao', 30], ['skate', 'skates', 'giày trượt', 50],
    ['sandal', 'sandals', 'dép quai', 10], ['mary', 'party shoes', 'giày búp bê', 30], ['hightop', 'high tops', 'giày cổ cao', 30],
    ['football', 'football boots', 'giày đá bóng', 30], ['bunny', 'bunny slippers', 'dép thỏ bông', 40], ['light', 'light-up shoes', 'giày phát sáng', 50],
  ],
  hat: [
    ['cap', 'cap', 'mũ lưỡi trai', 20], ['beanie', 'beanie', 'mũ len', 20], ['bow', 'bow', 'nơ', 10],
    ['flower', 'flower crown', 'vòng hoa', 30], ['cat', 'cat ears', 'tai mèo', 40],
    ['wizard', 'wizard hat', 'mũ phù thủy', 50], ['crown', 'crown', 'vương miện', 80],
    ['helmet', 'helmet', 'mũ phi hành gia', 100],
    ['bucket', 'bucket hat', 'mũ vành tròn', 20], ['straw', 'straw hat', 'mũ rơm', 20], ['party', 'party hat', 'mũ sinh nhật', 20],
    ['nonla', 'leaf hat', 'nón lá', 30], ['headphones', 'headphones', 'tai nghe', 30], ['bear', 'bear ears', 'tai gấu', 30], ['bunny', 'bunny ears', 'tai thỏ', 40],
    ['grad', 'graduation cap', 'mũ tốt nghiệp', 50], ['chef', 'chef hat', 'mũ đầu bếp', 40], ['fire', 'fire helmet', 'mũ cứu hỏa', 50],
    ['pirate', 'pirate hat', 'mũ cướp biển', 60], ['tiara', 'tiara', 'vương miện nhỏ', 60],
  ],
  glasses: [
    ['round', 'glasses', 'kính tròn', 10], ['sun', 'sunglasses', 'kính râm', 20],
    ['starry', 'star glasses', 'kính ngôi sao', 30],
    ['square', 'blue glasses', 'kính vuông', 10], ['heart', 'heart glasses', 'kính trái tim', 30], ['goggles', 'goggles', 'kính bơi', 30], ['mask', 'hero mask', 'mặt nạ siêu nhân', 50],
  ],
  neck: [
    ['bandana', 'bandana', 'khăn tam giác', 10], ['bowtie', 'bow tie', 'nơ cổ', 20], ['tie', 'tie', 'cà vạt', 20], ['scarf', 'scarf', 'khăn len', 20],
    ['pearls', 'necklace', 'vòng cổ', 30], ['lei', 'flower necklace', 'vòng hoa đeo cổ', 40], ['medal', 'medal', 'huy chương', 60],
  ],
  hand: [
    ['book', 'book', 'quyển sách', 10], ['cone', 'ice cream', 'kem', 10], ['balloon', 'balloon', 'bóng bay', 20],
    ['wand', 'magic wand', 'đũa phép', 50],
    ['lollipop', 'lollipop', 'kẹo mút', 10], ['flowers', 'flowers', 'bó hoa', 20], ['bear', 'teddy bear', 'gấu bông nhỏ', 30],
    ['umbrella', 'umbrella', 'cái ô', 30], ['camera', 'camera', 'máy ảnh', 40], ['lantern', 'star lantern', 'đèn ông sao', 40],
  ],
  back: [
    ['bag', 'backpack', 'ba lô', 30], ['cape', 'cape', 'áo choàng', 80], ['wings', 'wings', 'đôi cánh', 200],
    ['kite', 'kite', 'con diều', 40], ['guitar', 'guitar', 'đàn ghi-ta', 60], ['shell', 'turtle shell', 'mai rùa', 60],
    ['jetpack', 'jetpack', 'ba lô phản lực', 120], ['dragon', 'dragon wings', 'cánh rồng', 200],
  ],
  mouth: [
    ['smile', 'smile', 'cười mỉm', 0], ['grin', 'big smile', 'cười tươi', 0], ['gap', 'missing tooth', 'răng sún', 10],
    ['tongue', 'tongue out', 'lè lưỡi', 10], ['cat', 'cat smile', 'miệng mèo', 10], ['oh', 'wow', 'miệng tròn', 10],
  ],
  mark: [
    ['freckles', 'freckles', 'tàn nhang', 0], ['plaster', 'plaster', 'băng cá nhân', 10], ['hearts', 'hearts', 'má trái tim', 10], ['stars', 'stars', 'má ngôi sao', 10],
    ['whiskers', 'cat whiskers', 'râu mèo', 20], ['rainbow', 'rainbow', 'cầu vồng', 20], ['flag', 'flag', 'cờ đỏ sao vàng', 20],
  ],
  eyeColor: [
    ['own', 'black', 'đen', 0], ['#7a4a2b', 'brown', 'nâu', 0], ['#3f77c9', 'blue', 'xanh dương', 20], ['#3f8f5f', 'green', 'xanh lá', 20],
    ['#7a5bb8', 'purple', 'tím', 20], ['#c07a1c', 'gold', 'vàng', 20], ['#c94f7c', 'pink', 'hồng', 20], ['#6d7d8e', 'grey', 'xám', 20],
  ],
  eyes: [
    ['round', 'round eyes', 'mắt tròn', 0], ['smile', 'smiling eyes', 'mắt cười', 0],
    ['lash', 'long lashes', 'mi cong', 0], ['spark', 'sparkly eyes', 'mắt lấp lánh', 20],
    ['wink', 'wink', 'nháy mắt', 10], ['sleepy', 'sleepy eyes', 'mắt lim dim', 10], ['cat', 'cat eyes', 'mắt mèo', 20], ['starry', 'starry eyes', 'mắt ngôi sao', 30],
  ],
  skin: [
    ['#fbe0cb', 'my skin', 'màu da 1', 0], ['#f8d3b4', 'my skin', 'màu da 2', 0],
    ['#dfa77a', 'my skin', 'màu da 3', 0], ['#b97a50', 'my skin', 'màu da 4', 0],
    ['#8a5638', 'my skin', 'màu da 5', 0], ['#f3c6a0', 'my skin', 'màu da 6', 0], ['#cc8f63', 'my skin', 'màu da 7', 0], ['#6b4129', 'my skin', 'màu da 8', 0],
  ],
}
// Màu nhuộm cho áo, quần váy và giày đang mặc. 'own' trả món đồ về màu gốc.
const paints = [
  ['own', 'first colour', 'màu gốc', 0], ['#d9473f', 'red', 'đỏ', 10], ['#ef8354', 'orange', 'cam', 10], ['#f7c65b', 'yellow', 'vàng', 10], ['#4fb39a', 'green', 'xanh lá', 10],
  ['#7cc4e8', 'light blue', 'xanh da trời', 10], ['#4a6ec4', 'blue', 'xanh dương', 10], ['#8a6bd1', 'purple', 'tím', 10], ['#f2a7bd', 'pink', 'hồng', 10],
  ['#f3ede1', 'white', 'trắng', 10], ['#3f4256', 'black', 'đen', 10], ['#96684a', 'brown', 'nâu', 10],
]

// me: [x, y, bề rộng hình bé], pal: chỗ bạn thú đứng, floor: mép trên của phần sàn đi được.
// Mỗi món: [mã, tiếng Anh, tiếng Việt, giá, [x, y], cỡ thật, độ xa]. x, y tính theo % khung cảnh, neo ở giữa đáy: đây là chỗ bí mật,
// bé chỉ biết sau khi đổi sao. Cỡ thật là chiều cao theo cm, hoặc { wide } là bề rộng theo cm với món nằm trên mặt đất.
// Bề rộng trên màn hình được tính từ cỡ thật nên bé và đồ vật luôn đúng tỉ lệ. Độ xa chỉ cần ghi với món ở rất xa.
export const spaces = [
  { id: 'bedroom', name: 'Phòng ngủ', en: 'bedroom', price: 0, art: 'bed', wall: '#f7dccb', me: [52, 92, 25], pal: [72, 96], floor: 70, items: [
    ['rug', 'rug', 'tấm thảm', 20, [54, 98], { wide: 185 }], ['lamp', 'lamp', 'đèn', 40, [44, 67], 145],
    ['bed', 'bed', 'giường', 120, [19.5, 81], 104], ['painting', 'picture', 'bức tranh', 10, [61, 22], 52],
    ['plant', 'plant', 'chậu cây', 16, [94, 97], 62], ['teddy', 'teddy bear', 'gấu bông', 20, [21, 97], 42],
    ['clock', 'clock', 'đồng hồ', 20, [84, 23], 32], ['desk', 'desk', 'bàn học', 100, [86, 72], 95],
    ['shelf', 'bookshelf', 'kệ sách', 100, [63, 66], 132],
  ] },
  { id: 'kitchen', name: 'Phòng bếp', en: 'kitchen', price: 60, art: 'stove', wall: '#fbe7bd', me: [42, 94, 25], pal: [22, 97], floor: 71, items: [
    ['kettle', 'kettle', 'ấm nước', 10, [48, 47.6], 26], ['cups', 'cups', 'những chiếc cốc', 10, [54, 26], 32],
    ['cake', 'cake', 'bánh kem', 20, [64, 48], 30], ['chair', 'chair', 'ghế', 30, [62.5, 97], 78],
    ['cupboard', 'cupboard', 'tủ bếp', 40, [29, 28], 60], ['table', 'table', 'cái bàn', 50, [84, 90], 82],
    ['stove', 'stove', 'bếp', 80, [30, 71], 92], ['fridge', 'fridge', 'tủ lạnh', 100, [11, 74], 158],
  ] },
  { id: 'play', name: 'Phòng chơi', en: 'playroom', price: 80, art: 'robot', wall: '#cfe2f5', me: [58, 92, 25], pal: [73, 97], floor: 70, items: [
    ['ball', 'ball', 'quả bóng', 10, [49, 95.5], 22], ['blocks', 'blocks', 'khối gỗ', 20, [91, 77], 32],
    ['kite', 'kite', 'con diều', 20, [30, 33], 75], ['drum', 'drum', 'cái trống', 30, [88, 98], 50],
    ['robot', 'robot', 'rô bốt', 40, [70, 74], 60], ['beanbag', 'beanbag', 'ghế lười', 50, [13, 98], 66],
    ['train', 'train', 'tàu hỏa', 80, [81, 37], 28], ['tent', 'tent', 'lều', 100, [19, 78], 128],
  ] },
  { id: 'flowers', garden: true, name: 'Vườn hoa', en: 'flower garden', price: 0, art: 'flower', outdoor: true, me: [52, 94, 22], pal: [73, 97], floor: 69, items: [
    ['pots', 'flower pots', 'chậu hoa', 10, [12, 93], 56], ['pinwheel', 'pinwheel', 'chong chóng', 10, [93, 93], 85],
    ['gnome', 'gnome', 'chú lùn', 20, [62, 82], 56], ['wheelbarrow', 'wheelbarrow', 'xe hoa', 40, [36, 88], 62],
    ['stringlights', 'string lights', 'đèn dây', 40, [50, 20.5], { wide: 700 }], ['flowerarch', 'flower arch', 'cổng hoa', 60, [80.5, 66], 215],
  ] },
  { id: 'yard', garden: true, name: 'Sân vườn', en: 'garden', price: 100, art: 'tree', outdoor: true, me: [52, 92, 22], pal: [70, 97], floor: 64, items: [
    ['birdhouse', 'birdhouse', 'nhà chim', 20, [70, 64], 165], ['bench', 'bench', 'ghế dài', 50, [87, 77], 76],
    ['tree', 'apple tree', 'cây táo', 80, [16, 65], 255], ['swing', 'swing', 'xích đu', 100, [47, 66], 185],
    ['fountain', 'fountain', 'đài phun nước', 100, [14, 97], 105],
  ] },
  { id: 'park', garden: true, name: 'Đồi dã ngoại', en: 'picnic hill', price: 110, art: 'picnic', outdoor: true, me: [46, 90, 22], pal: [86, 97], floor: 64, items: [
    ['sunflower', 'sunflower', 'hướng dương', 20, [13, 68], 155], ['lantern', 'lantern', 'đèn vườn', 30, [56, 68], 100],
    ['picnic', 'picnic', 'thảm dã ngoại', 50, [25, 98], { wide: 130 }], ['pond', 'pond', 'ao cá', 80, [63, 97], { wide: 105 }],
    ['mushroom', 'mushroom house', 'nhà nấm', 200, [82, 77], 130],
  ] },
  { id: 'orchard', garden: true, name: 'Vườn quả', en: 'orchard', price: 120, art: 'orangetree', outdoor: true, me: [45, 93, 22], pal: [19, 98], floor: 64, items: [
    ['fruitbasket', 'fruit basket', 'giỏ quả', 10, [37, 82], 34], ['strawberry', 'strawberries', 'dâu tây', 20, [13, 84], { wide: 95 }],
    ['watermelon', 'watermelon', 'dưa hấu', 20, [33, 95], 28], ['pumpkin', 'pumpkin', 'bí ngô', 30, [57, 97], 40],
    ['ladder', 'ladder', 'cái thang', 30, [30, 67], 185], ['scarecrow', 'scarecrow', 'bù nhìn', 50, [50, 66], 155],
    ['orangetree', 'orange tree', 'cây cam', 60, [16, 66], 235], ['hammock', 'hammock', 'cái võng', 80, [81.5, 95], 84],
    ['grapes', 'grapes', 'giàn nho', 100, [81, 63], 195],
  ] },
  { id: 'lily', garden: true, name: 'Ao sen', en: 'lily pond', price: 140, art: 'lotus', outdoor: true, me: [47, 94, 22], pal: [28, 98], floor: 82, items: [
    ['lilypads', 'lily pads', 'lá sen', 10, [52, 70], { wide: 95 }], ['reeds', 'reeds', 'cây lau', 10, [36, 84], 110],
    ['lotus', 'lotus', 'hoa sen', 20, [82, 69], 34], ['frog', 'frog', 'con ếch', 20, [64, 92], 18],
    ['swan', 'swan', 'thiên nga', 40, [68, 71], 80], ['stonelamp', 'stone lamp', 'đèn đá', 40, [92, 95], 95],
    ['bridge', 'bridge', 'cây cầu', 100, [56, 61], { wide: 290 }], ['gazebo', 'gazebo', 'nhà chòi', 120, [16.5, 77], 188],
  ] },
  { id: 'greenhouse', garden: true, name: 'Nhà kính', en: 'greenhouse', price: 160, art: 'cactus', outdoor: true, inside: true, me: [53, 94, 22], pal: [33, 97], floor: 72, items: [
    ['cactus', 'cactus', 'xương rồng', 10, [71, 90], 45], ['wateringcan', 'watering can', 'bình tưới', 20, [12, 97], 32],
    ['bigleaf', 'big plant', 'cây lá to', 20, [93, 98], 75], ['hangingpot', 'hanging pot', 'chậu treo', 30, [61, 24], 78],
    ['terrarium', 'terrarium', 'vườn trong lọ', 40, [60, 76], 66], ['flowershelf', 'flower shelf', 'kệ hoa', 80, [13, 76], 118],
    ['banana', 'banana tree', 'cây chuối', 80, [83, 75], 185], ['eggchair', 'swing chair', 'ghế xích đu', 100, [39, 80], 162],
  ] },
  { id: 'bath', name: 'Phòng tắm', en: 'bathroom', price: 120, art: 'tub', wall: '#bfe3ea', me: [54, 93, 25], pal: [73, 97], floor: 72, items: [
    ['toothbrush', 'toothbrush', 'bàn chải', 10, [14, 28.8], 24], ['duck', 'duck', 'vịt vàng', 10, [34, 96], 16],
    ['shampoo', 'shampoo', 'dầu gội', 16, [26, 28.8], 26], ['towel', 'towel', 'khăn tắm', 16, [70, 50], 68],
    ['bathmat', 'bath mat', 'thảm tắm', 20, [54, 99], { wide: 85 }], ['sink', 'sink', 'bồn rửa mặt', 80, [89, 76], 140],
    ['tub', 'bathtub', 'bồn tắm', 100, [21, 82], 90],
  ] },
  { id: 'beach', name: 'Bãi biển', en: 'beach', price: 150, art: 'palm', outdoor: true, me: [46, 90, 22], pal: [71, 98], floor: 64, items: [
    ['starfish', 'starfish', 'sao biển', 10, [7, 98], 16],
    ['beachball', 'beach ball', 'bóng bãi biển', 10, [57, 97], 32], ['crab', 'crab', 'con cua', 20, [42, 98], 16],
    ['surfboard', 'surfboard', 'ván lướt sóng', 30, [33, 72], 150],
    ['sandcastle', 'sandcastle', 'lâu đài cát', 30, [22, 96], 45],
    ['umbrella', 'umbrella', 'cái ô', 40, [82, 97], 145], ['palm', 'palm tree', 'cây dừa', 80, [16.5, 78], 255],
    ['boat', 'boat', 'thuyền buồm', 100, [57, 58], 230, .5],
    ['lighthouse', 'lighthouse', 'hải đăng', 120, [90, 53], 1000, .098],
  ] },
].map(space => ({ ...space, items: space.items.map(([id, en, vi, price, [x, y], real, near = depth(y, space.outdoor && !space.inside)]) => ({ id, en, vi, price, near,
  at: [x, y, Math.min(100, widthOf(typeof real === 'number' ? { cm: real } : real, thingRatio(id), space.me[2], near))], space: space.id, use: uses[id] })) }))

// Kiểu chỉ hiện cho bé gái hoặc bé trai. Kiểu không ghi ở đây thì bé nào cũng dùng được.
const onlyFor = {
  girl: { hair: ['pony', 'bob', 'long', 'buns', 'braids', 'twintails', 'topbun', 'lowbuns', 'sidebraid', 'wavy'], top: ['dress', 'princess', 'sundress', 'fairy'],
    bottom: ['skirt', 'tutu', 'pleat', 'maxi'], shoes: ['mary'], hat: ['bow', 'flower', 'tiara'], neck: ['pearls'], eyes: ['lash'] },
  boy: { hair: ['short', 'spiky', 'crew', 'bowl', 'quiff', 'part', 'messy', 'fade', 'mohawk'], top: ['tux'], neck: ['tie'] },
}
// Kiểu ban đầu của mỗi giới tính.
export const genders = [
  { value: 'girl', label: 'Bé gái', look: { hair: 'pony', topColor: '#f2a7bd', bottom: 'skirt', eyes: 'lash' } },
  { value: 'boy', label: 'Bé trai', look: { hair: 'short', topColor: '#5b8ed6', bottom: 'shorts', eyes: 'round' } },
]
export const suits = (gender, { slot, value }) => !gender || !Object.entries(onlyFor).some(([other, styles]) => other !== gender && styles[slot]?.includes(value))

const list = (slot, rows) => rows.map(([value, en, vi, price]) => ({ id: slot + ':' + value, slot, value, en, vi, price }))
const free = rows => rows.map(([care, en, vi]) => ({ id: 'care:' + care, care, en, vi, price: 0 }))

export const wallColors = { green: '#cfe6dc', blue: '#c9e2f2', yellow: '#fbe3a1', purple: '#dcd0f0', pink: '#f6c9d6' }
const walls = list('wall', [['plain', 'plain', 'màu ban đầu', 0], ['green', 'green', 'xanh lá', 10], ['blue', 'blue', 'xanh dương', 10],
  ['yellow', 'yellow', 'vàng', 10], ['purple', 'purple', 'tím', 10], ['pink', 'pink', 'hồng', 10]])

const pets = list('pet', [['cat', 'cat', 'mèo', 80], ['dog', 'dog', 'cún', 80], ['bunny', 'bunny', 'thỏ', 80],
  ['fox', 'fox', 'cáo', 100], ['penguin', 'penguin', 'chim cánh cụt', 100], ['panda', 'panda', 'gấu trúc', 120]])
const petClothes = list('acc', [['scarf', 'scarf', 'khăn quàng', 20], ['bow', 'bow tie', 'nơ cổ', 20], ['party', 'party hat', 'mũ tiệc', 30],
  ['crown', 'crown', 'vương miện', 80]])

export const gardenLines = { butterfly: ['Fly, butterfly!', 'Bươm bướm bay tới đậu trên hoa.'], bee: ['Buzz, buzz! A bee!', 'Ong đi tìm mật. Con đứng xa một chút nhé.'],
  bird: ['Tweet, tweet! A bird!', 'Chim sẻ bay qua vườn, hót líu lo.'] }
const gardenCare = free([['water', 'water', 'tưới nước'], ['butterfly', 'butterfly', 'bươm bướm'], ['bee', 'bee', 'ong'], ['bird', 'bird', 'chim']])
  .map(item => ({ ...item, id: 'tend:' + item.care, tend: true }))

// Mỗi trò chơi xong, vườn hoa nở thêm hoa.
export const flowerColors = ['#e2574c', '#ffb14a', '#f7c65b', '#5b8ed6', '#f2658b', '#8a6bd1', '#ef8354', '#4fb39a', '#b79bec', '#f7a1b8', '#7aa7e8', '#e2434b']

// Nhóm trang phục có nhiều phần thì bé chọn tiếp phần nhỏ, ví dụ Áo có Kiểu và Màu.
const heroGroup = (id, name, en, icon, parts, more) => ({ id, name, en, icon, ...more, items: parts.flatMap(([slot, , rows = wardrobe[slot]]) => list(slot, rows)),
  ...(parts.length > 1 ? { parts: parts.map(([slot, label]) => ({ id: slot, name: label })) } : {}) })

// icon: hình trên nút nhóm. Đồ của bé được vẽ thử lên chính nhân vật, nên chỉ cần ngoại hình mẫu.
export const tabs = [
  { id: 'hero', name: 'Nhân vật', en: 'Me!', groups: [
    heroGroup('hair', 'Tóc', 'Hair', { only: 'hair', look: { hair: 'buns' } }, [['hair', 'Kiểu'], ['hairColor', 'Màu']], { boy: { icon: { only: 'hair', look: { hair: 'spiky' } } } }),
    heroGroup('face', 'Mặt', 'Face', { only: 'face', look: {} }, [['eyes', 'Mắt'], ['eyeColor', 'Màu mắt'], ['mouth', 'Miệng'], ['mark', 'Má']]),
    heroGroup('skin', 'Màu da', 'My skin', null, [['skin', 'Màu da']], { tones: ['#fbe0cb', '#dfa77a', '#8a5638'] }),
    heroGroup('top', 'Áo', 'Tops', { only: 'top', look: { top: 'star', topDye: 'own' } }, [['top', 'Kiểu'], ['topDye', 'Màu', paints]]),
    heroGroup('bottom', 'Quần váy', 'Trousers and skirts', { only: 'bottom', look: { bottom: 'skirt', top: 'tee', bottomDye: 'own' } }, [['bottom', 'Kiểu'], ['bottomDye', 'Màu', paints]],
      { boy: { name: 'Quần', en: 'Trousers', icon: { only: 'bottom', look: { bottom: 'jeans', top: 'tee', bottomDye: 'own' } } } }),
    heroGroup('shoes', 'Giày', 'Shoes', { only: 'shoes', look: { shoes: 'boots', shoeDye: 'own' } }, [['shoes', 'Kiểu'], ['shoeDye', 'Màu', paints]]),
    heroGroup('hat', 'Mũ', 'Hats', { only: 'hat', look: { hat: 'cap' } }, [['hat', 'Mũ']]),
    heroGroup('extras', 'Phụ kiện', 'Cool things', { only: 'glasses', look: { glasses: 'sun' } }, [['glasses', 'Kính'], ['neck', 'Cổ'], ['hand', 'Tay'], ['back', 'Lưng']]),
  ] },
  { id: 'home', name: 'Không gian', en: 'My places!', groups: [
    ...spaces.filter(space => !space.garden).map(space => ({ id: space.id, name: space.name, en: 'The ' + space.en + '!', space, items: space.items })),
    { id: 'paint', name: 'Màu tường', en: 'Wall colours', items: walls },
  ] },
  { id: 'pet', name: 'Thú cưng', en: 'My pets!', groups: [
    ...pets.map(({ value }) => ({ id: value, name: petHomes[value].name, en: petHomes[value].en, pet: value, items: petHomes[value].acts })),
    { id: 'dress', name: 'Phụ kiện thú', en: 'Dress up', items: petClothes },
  ] },
  { id: 'garden', name: 'Vườn', en: 'My garden!', groups: [
    ...spaces.filter(space => space.garden).map(space => ({ id: space.id, name: space.name, en: 'The ' + space.en + '!', space, items: space.items })),
    { id: 'tend', name: 'Chăm vườn', en: 'In the garden', items: gardenCare },
  ] },
]

// Nhóm trang phục của riêng một bé: chỉ có kiểu hợp giới tính, và mọi món bé đã có.
export const heroGroups = kid => tabs[0].groups.map(group => ({ ...group, ...group[kid.gender],
  items: group.items.filter(item => suits(kid.gender, item) || kid.owned.includes(item.id)) }))

export const findSpace = id => spaces.find(space => space.id === id)
export const findPet = value => pets.find(pet => pet.value === value)

const purchasable = new Map()
for (const tab of tabs) for (const group of tab.groups) {
  if (group.space?.price) purchasable.set('space:' + group.id, { id: 'space:' + group.id, opens: group.id, en: group.space.en, vi: group.name.toLowerCase(),
    price: group.space.price, art: group.space.art, tab: tab.id, group: group.id })
  if (group.pet) purchasable.set('pet:' + group.pet, { ...findPet(group.pet), tab: tab.id, group: group.id })
  for (const item of group.items) if (!item.care && !item.act) purchasable.set(item.id, { ...item, tab: tab.id, group: group.id, ...(group.parts ? { part: item.slot } : {}) })
}
export const findItem = id => purchasable.get(id) ?? null
export const allItems = [...purchasable.values()]

// Bốn món gợi ý khi phòng còn trống, đều vừa số sao của buổi đầu.
export const firstPicks = ['rug', 'teddy', 'plant', 'lamp'].map(findItem)

export { thingRatio }
