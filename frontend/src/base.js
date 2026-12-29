// Bản dùng thử chạy tại /demo với máy chủ, phiên và dữ liệu riêng. Mọi địa chỉ API và trang của Meyu phải bắt đầu bằng base,
// nếu không trang dùng thử sẽ gọi nhầm sang web thật. Tài nguyên tĩnh (/art, /mascots, /audio, /models) dùng chung nên không cần.
export const demoPath = '/demo'
const within = (path, root) => path === root || path.startsWith(root + '/')
export const siteBase = pathname => within(pathname, demoPath) ? demoPath : ''
export const base = siteBase(globalThis.location?.pathname ?? '/')
export const isDemo = base !== ''
export const inSite = (path, root = base) => within(path.split('?')[0], root) || !root
// Phần địa chỉ để nhận diện trang, giống nhau ở web thật và bản dùng thử.
export const withoutBase = (url, root = base) => root && inSite(url, root) ? url.slice(root.length).replace(/^(?!\/)/, '/') : url
