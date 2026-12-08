// 岛仔插件：两步验证码（TOTP）。纯 JavaScript 实现 SHA1/SHA256/SHA512 + HMAC + PBKDF2，
// 密钥（Base32 明文）经密钥文件派生加密后只以密文形式存在插件 storage 里。
// 派生用的密钥由用户在「授权数据源」指定的本地密钥文件提供，不写进插件数据。

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const K512 = [
    0x428a2f98d728ae22n, 0x7137449123ef65cdn, 0xb5c0fbcfec4d3b2fn, 0xe9b5dba58189dbbcn,
    0x3956c25bf348b538n, 0x59f111f1b605d019n, 0x923f82a4af194f9bn, 0xab1c5ed5da6d8118n,
    0xd807aa98a3030242n, 0x12835b0145706fben, 0x243185be4ee4b28cn, 0x550c7dc3d5ffb4e2n,
    0x72be5d74f27b896fn, 0x80deb1fe3b1696b1n, 0x9bdc06a725c71235n, 0xc19bf174cf692694n,
    0xe49b69c19ef14ad2n, 0xefbe4786384f25e3n, 0x0fc19dc68b8cd5b5n, 0x240ca1cc77ac9c65n,
    0x2de92c6f592b0275n, 0x4a7484aa6ea6e483n, 0x5cb0a9dcbd41fbd4n, 0x76f988da831153b5n,
    0x983e5152ee66dfabn, 0xa831c66d2db43210n, 0xb00327c898fb213fn, 0xbf597fc7beef0ee4n,
    0xc6e00bf33da88fc2n, 0xd5a79147930aa725n, 0x06ca6351e003826fn, 0x142929670a0e6e70n,
    0x27b70a8546d22ffcn, 0x2e1b21385c26c926n, 0x4d2c6dfc5ac42aedn, 0x53380d139d95b3dfn,
    0x650a73548baf63den, 0x766a0abb3c77b2a8n, 0x81c2c92e47edaee6n, 0x92722c851482353bn,
    0xa2bfe8a14cf10364n, 0xa81a664bbc423001n, 0xc24b8b70d0f89791n, 0xc76c51a30654be30n,
    0xd192e819d6ef5218n, 0xd69906245565a910n, 0xf40e35855771202an, 0x106aa07032bbd1b8n,
    0x19a4c116b8d2d0c8n, 0x1e376c085141ab53n, 0x2748774cdf8eeb99n, 0x34b0bcb5e19b48a8n,
    0x391c0cb3c5c95a63n, 0x4ed8aa4ae3418acbn, 0x5b9cca4f7763e373n, 0x682e6ff3d6b2b8a3n,
    0x748f82ee5defb2fcn, 0x78a5636f43172f60n, 0x84c87814a1f0ab72n, 0x8cc702081a6439ecn,
    0x90befffa23631e28n, 0xa4506cebde82bde9n, 0xbef9a3f7b2c67915n, 0xc67178f2e372532bn,
    0xca273eceea26619cn, 0xd186b8c721c0c207n, 0xeada7dd6cde0eb1en, 0xf57d4f7fee6ed178n,
    0x06f067aa72176fban, 0x0a637dc5a2c898a6n, 0x113f9804bef90daen, 0x1b710b35131c471bn,
    0x28db77f523047d84n, 0x32caab7b40c72493n, 0x3c9ebe0a15c9bebcn, 0x431d67c49c100d4cn,
    0x4cc5d4becb3e42b6n, 0x597f299cfc657e2an, 0x5fcb6fab3ad6faecn, 0x6c44198c4a475817n
];

// 严格按 Base32 解码：除空格、连字符和结尾填充外，出现其他字符即视为没填对。
function base32Decode(raw) {
    const text = String(raw || "")
        .toUpperCase()
        .replace(/[\s\-]/g, "")
        .replace(/=+$/, "");
    if (!text) return null;
    let bits = 0;
    let value = 0;
    const out = [];
    for (let i = 0; i < text.length; i++) {
        const index = B32.indexOf(text[i]);
        if (index < 0) return null;
        value = (value << 5) | index;
        bits += 5;
        if (bits >= 8) {
            bits -= 8;
            out.push((value >>> bits) & 0xff);
        }
    }
    return out.length >= 10 ? out : null;
}

// SHA-1 与 SHA-256 用 8 字节长度域，SHA-512 用 16 字节长度域。
function padMessage(bytes, blockSize, lengthBytes) {
    const width = lengthBytes || 8;
    const length = bytes.length;
    const withOne = length + 1;
    const zeros = (blockSize - width - (withOne % blockSize) + blockSize) % blockSize;
    const total = withOne + zeros + width;
    const message = new Uint8Array(total);
    message.set(bytes);
    message[length] = 0x80;
    const bits = length * 8;
    for (let i = 0; i < 8; i++) {
        message[total - 1 - i] = Math.floor(bits / Math.pow(256, i)) & 0xff;
    }
    return message;
}

function toBytes(words) {
    const out = new Uint8Array(words.length * 4);
    for (let i = 0; i < words.length; i++) {
        const word = words[i];
        out[i * 4] = (word >>> 24) & 0xff;
        out[i * 4 + 1] = (word >>> 16) & 0xff;
        out[i * 4 + 2] = (word >>> 8) & 0xff;
        out[i * 4 + 3] = word & 0xff;
    }
    return out;
}

function sha1(bytes) {
    const message = padMessage(bytes, 64);
    let h0 = 0x67452301;
    let h1 = 0xefcdab89;
    let h2 = 0x98badcfe;
    let h3 = 0x10325476;
    let h4 = 0xc3d2e1f0;
    const w = new Array(80);
    for (let offset = 0; offset < message.length; offset += 64) {
        for (let t = 0; t < 16; t++) {
            w[t] = (message[offset + t * 4] << 24) | (message[offset + t * 4 + 1] << 16) |
                (message[offset + t * 4 + 2] << 8) | message[offset + t * 4 + 3];
        }
        for (let t = 16; t < 80; t++) {
            const x = w[t - 3] ^ w[t - 8] ^ w[t - 14] ^ w[t - 16];
            w[t] = (x << 1) | (x >>> 31);
        }
        let a = h0;
        let b = h1;
        let c = h2;
        let d = h3;
        let e = h4;
        for (let t = 0; t < 80; t++) {
            let f;
            let k;
            if (t < 20) {
                f = (b & c) | (~b & d);
                k = 0x5a827999;
            } else if (t < 40) {
                f = b ^ c ^ d;
                k = 0x6ed9eba1;
            } else if (t < 60) {
                f = (b & c) | (b & d) | (c & d);
                k = 0x8f1bbcdc;
            } else {
                f = b ^ c ^ d;
                k = 0xca62c1d6;
            }
            const temp = ((((a << 5) | (a >>> 27)) + f + e + k + w[t]) | 0);
            e = d;
            d = c;
            c = ((b << 30) | (b >>> 2)) | 0;
            b = a;
            a = temp;
        }
        h0 = (h0 + a) | 0;
        h1 = (h1 + b) | 0;
        h2 = (h2 + c) | 0;
        h3 = (h3 + d) | 0;
        h4 = (h4 + e) | 0;
    }
    return toBytes([h0, h1, h2, h3, h4]);
}

const SHA256_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
];

function sha256(bytes) {
    const message = padMessage(bytes, 64);
    const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const w = new Array(64);
    for (let offset = 0; offset < message.length; offset += 64) {
        for (let t = 0; t < 16; t++) {
            w[t] = ((message[offset + t * 4] << 24) | (message[offset + t * 4 + 1] << 16) |
                (message[offset + t * 4 + 2] << 8) | message[offset + t * 4 + 3]) | 0;
        }
        for (let t = 16; t < 64; t++) {
            const s0 = ((w[t - 15] >>> 7) | (w[t - 15] << 25)) ^ ((w[t - 15] >>> 18) | (w[t - 15] << 14)) ^ (w[t - 15] >>> 3);
            const s1 = ((w[t - 2] >>> 17) | (w[t - 2] << 15)) ^ ((w[t - 2] >>> 19) | (w[t - 2] << 13)) ^ (w[t - 2] >>> 10);
            w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
        }
        let a = h[0];
        let b = h[1];
        let c = h[2];
        let d = h[3];
        let e = h[4];
        let f = h[5];
        let g = h[6];
        let hh = h[7];
        for (let t = 0; t < 64; t++) {
            const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
            const ch = (e & f) ^ (~e & g);
            const temp1 = (hh + S1 + ch + SHA256_K[t] + w[t]) | 0;
            const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
            const maj = (a & b) ^ (a & c) ^ (b & c);
            const temp2 = (S0 + maj) | 0;
            hh = g;
            g = f;
            f = e;
            e = (d + temp1) | 0;
            d = c;
            c = b;
            b = a;
            a = (temp1 + temp2) | 0;
        }
        h[0] = (h[0] + a) | 0;
        h[1] = (h[1] + b) | 0;
        h[2] = (h[2] + c) | 0;
        h[3] = (h[3] + d) | 0;
        h[4] = (h[4] + e) | 0;
        h[5] = (h[5] + f) | 0;
        h[6] = (h[6] + g) | 0;
        h[7] = (h[7] + hh) | 0;
    }
    return toBytes(h);
}

const MASK64 = (1n << 64n) - 1n;

function rotr64(value, shift) {
    return ((value >> shift) | (value << (64n - shift))) & MASK64;
}

function sha512(bytes) {
    const message = padMessage(bytes, 128, 16);
    const h = [
        0x6a09e667f3bcc908n, 0xbb67ae8584caa73bn, 0x3c6ef372fe94f82bn, 0xa54ff53a5f1d36f1n,
        0x510e527fade682d1n, 0x9b05688c2b3e6c1fn, 0x1f83d9abfb41bd6bn, 0x5be0cd19137e2179n
    ];
    const w = new Array(80);
    for (let offset = 0; offset < message.length; offset += 128) {
        for (let t = 0; t < 16; t++) {
            let word = 0n;
            for (let i = 0; i < 8; i++) {
                word = (word << 8n) | BigInt(message[offset + t * 8 + i]);
            }
            w[t] = word;
        }
        for (let t = 16; t < 80; t++) {
            const x = w[t - 15];
            const y = w[t - 2];
            const s0 = rotr64(x, 1n) ^ rotr64(x, 8n) ^ (x >> 7n);
            const s1 = rotr64(y, 19n) ^ rotr64(y, 61n) ^ (y >> 6n);
            w[t] = (w[t - 16] + s0 + w[t - 7] + s1) & MASK64;
        }
        let a = h[0];
        let b = h[1];
        let c = h[2];
        let d = h[3];
        let e = h[4];
        let f = h[5];
        let g = h[6];
        let hh = h[7];
        for (let t = 0; t < 80; t++) {
            const S1 = rotr64(e, 14n) ^ rotr64(e, 18n) ^ rotr64(e, 41n);
            const ch = (e & f) ^ (~e & g & MASK64);
            const temp1 = (hh + S1 + ch + K512[t] + w[t]) & MASK64;
            const S0 = rotr64(a, 28n) ^ rotr64(a, 34n) ^ rotr64(a, 39n);
            const maj = (a & b) ^ (a & c) ^ (b & c);
            const temp2 = (S0 + maj) & MASK64;
            hh = g;
            g = f;
            f = e;
            e = (d + temp1) & MASK64;
            d = c;
            c = b;
            b = a;
            a = (temp1 + temp2) & MASK64;
        }
        h[0] = (h[0] + a) & MASK64;
        h[1] = (h[1] + b) & MASK64;
        h[2] = (h[2] + c) & MASK64;
        h[3] = (h[3] + d) & MASK64;
        h[4] = (h[4] + e) & MASK64;
        h[5] = (h[5] + f) & MASK64;
        h[6] = (h[6] + g) & MASK64;
        h[7] = (h[7] + hh) & MASK64;
    }
    const out = new Uint8Array(64);
    for (let i = 0; i < 8; i++) {
        let word = h[i];
        for (let j = 7; j >= 0; j--) {
            out[i * 8 + j] = Number(word & 0xffn);
            word >>= 8n;
        }
    }
    return out;
}

const HASHES = { SHA1: sha1, SHA256: sha256, SHA512: sha512 };

function concatBytes(left, right) {
    const out = new Uint8Array(left.length + right.length);
    out.set(left);
    out.set(right, left.length);
    return out;
}

function hmac(algorithm, key, message) {
    const hash = HASHES[algorithm];
    const blockSize = algorithm === "SHA512" ? 128 : 64;
    let use = key;
    if (use.length > blockSize) use = hash(use);
    const inner = new Uint8Array(blockSize);
    const outer = new Uint8Array(blockSize);
    for (let i = 0; i < blockSize; i++) {
        const byte = i < use.length ? use[i] : 0;
        inner[i] = byte ^ 0x36;
        outer[i] = byte ^ 0x5c;
    }
    return hash(concatBytes(outer, hash(concatBytes(inner, message))));
}

function hotp(algorithm, key, counter, digits) {
    const message = new Uint8Array(8);
    let rest = counter;
    for (let i = 7; i >= 0; i--) {
        message[i] = rest % 256;
        rest = Math.floor(rest / 256);
    }
    const digest = hmac(algorithm, key, message);
    const offset = digest[digest.length - 1] & 0x0f;
    const binary = ((digest[offset] & 0x7f) << 24) | (digest[offset + 1] << 16) |
        (digest[offset + 2] << 8) | digest[offset + 3];
    const code = (binary >>> 0) % Math.pow(10, digits);
    return String(code).padStart(digits, "0");
}

// —— 插件侧加密层 ——
// 宿主不提供 crypto、随机数、密码类设置项，也没有凭据通道，所以这里全部用纯 JS 实现：
//   密钥：不落盘，由用户在「授权数据源」里指定的本地密钥文件提供（source.read: file）
//   派生：PBKDF2-HMAC-SHA256 单轮 + 随机盐（输出 32 字节，再拆成加密键与校验键）
//   加密：HMAC-SHA256 计数器密钥流与明文异或
//   完整性：HMAC-SHA256 标签，密钥文件写错或换了文件都会被识别出来
// 密文写进插件 storage，设置文件里只剩名称，不再出现 Base32 密钥。
//
// 单轮的原因：宿主给插件的单次计算预算只有几十毫秒（实测 50 次 HMAC 约 20 ms，
// 200 次就判超时），迭代到 10 万级在一轮刷新里算不完，分批跨刷新又要顶上几十小时。
// 所以抗暴力只能靠密钥本身的高熵：密钥文件里放 32 位以上的随机串，不要用短口令。

const VAULT_VERSION = 1;
const KDF_ITERATIONS = 1;
const MIN_KEY_LENGTH = 24;
const PENDING_DELETE_MS = 6000;
const MAX_ROWS = 5;
const CARD_WIDTH = 387;
const ROW_HEIGHT = 48;

// 派生过的键留在模块里，避免每 60 秒都重算一遍 PBKDF2。
let KEY_CACHE = null;

function toHex(bytes) {
    let text = "";
    for (let i = 0; i < bytes.length; i++) {
        const byte = bytes[i] & 0xff;
        text += (byte < 16 ? "0" : "") + byte.toString(16);
    }
    return text;
}

function fromHex(hex) {
    const text = String(hex || "");
    const out = new Uint8Array(Math.floor(text.length / 2));
    for (let i = 0; i < out.length; i++) {
        const byte = parseInt(text.slice(i * 2, i * 2 + 2), 16);
        if (isNaN(byte)) return null;
        out[i] = byte;
    }
    return out;
}

// 宿主没有 TextEncoder，这里手写 UTF-8 编解码，名称里带中文也能正确加解密。
function utf8Encode(text) {
    const value = String(text == null ? "" : text);
    const out = [];
    for (let i = 0; i < value.length; i++) {
        let code = value.charCodeAt(i);
        if (code >= 0xd800 && code <= 0xdbff && i + 1 < value.length) {
            const low = value.charCodeAt(i + 1);
            if (low >= 0xdc00 && low <= 0xdfff) {
                code = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00);
                i++;
            }
        }
        if (code < 0x80) {
            out.push(code);
        } else if (code < 0x800) {
            out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
        } else if (code < 0x10000) {
            out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
        } else {
            out.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f),
                0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
        }
    }
    return new Uint8Array(out);
}

function utf8Decode(bytes) {
    let text = "";
    let i = 0;
    while (i < bytes.length) {
        const first = bytes[i];
        let code = 0;
        let width = 1;
        if (first < 0x80) {
            code = first;
        } else if (first >= 0xf0) {
            code = first & 0x07;
            width = 4;
        } else if (first >= 0xe0) {
            code = first & 0x0f;
            width = 3;
        } else if (first >= 0xc0) {
            code = first & 0x1f;
            width = 2;
        } else {
            i++;
            continue;
        }
        if (i + width > bytes.length) break;
        for (let k = 1; k < width; k++) code = (code << 6) | (bytes[i + k] & 0x3f);
        i += width;
        if (code > 0xffff) {
            code -= 0x10000;
            text += String.fromCharCode(0xd800 + (code >> 10), 0xdc00 + (code & 0x3ff));
        } else {
            text += String.fromCharCode(code);
        }
    }
    return text;
}

// PBKDF2-HMAC-SHA256，只取一个 32 字节的块，够派生两把键。
function pbkdf2Sha256(passwordBytes, saltBytes, iterations, outLength) {
    const blocks = Math.ceil(outLength / 32);
    const out = new Uint8Array(blocks * 32);
    for (let block = 1; block <= blocks; block++) {
        const index = new Uint8Array([(block >>> 24) & 0xff, (block >>> 16) & 0xff, (block >>> 8) & 0xff, block & 0xff]);
        let u = hmac("SHA256", passwordBytes, concatBytes(saltBytes, index));
        const acc = new Uint8Array(u);
        for (let round = 1; round < iterations; round++) {
            u = hmac("SHA256", passwordBytes, u);
            for (let k = 0; k < 32; k++) acc[k] ^= u[k];
        }
        out.set(acc, (block - 1) * 32);
    }
    return out.length === outLength ? out : out.subarray(0, outLength);
}

function deriveKeys(passphrase, saltHex, iterations) {
    const source = String(passphrase || "");
    const salt = String(saltHex || "");
    const rounds = iterations > 0 ? iterations : KDF_ITERATIONS;
    if (KEY_CACHE && KEY_CACHE.pass === source && KEY_CACHE.salt === salt && KEY_CACHE.rounds === rounds) {
        return KEY_CACHE.keys;
    }
    const saltBytes = fromHex(salt) || utf8Encode(salt);
    const base = pbkdf2Sha256(utf8Encode(source), saltBytes, rounds, 32);
    const keys = {
        enc: hmac("SHA256", base, utf8Encode("otp-vault/enc")),
        mac: hmac("SHA256", base, utf8Encode("otp-vault/mac"))
    };
    KEY_CACHE = { pass: source, salt: salt, rounds: rounds, keys: keys };
    return keys;
}

// 计数器密钥流：每 32 字节用 HMAC 生成一段，直接与明文异或。
function keyStream(key, ivHex, counter, length) {
    const out = new Uint8Array(length);
    let filled = 0;
    let block = 0;
    while (filled < length) {
        const digest = hmac("SHA256", key, utf8Encode("ks|" + ivHex + "|" + counter + "|" + block));
        const take = Math.min(32, length - filled);
        out.set(digest.subarray(0, take), filled);
        filled += take;
        block++;
    }
    return out;
}

function xorText(key, ivHex, counter, text) {
    const data = utf8Encode(text);
    const stream = keyStream(key, ivHex, counter, data.length);
    const out = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) out[i] = data[i] ^ stream[i];
    return toHex(out);
}

function unxorText(key, ivHex, counter, hex) {
    const data = fromHex(hex);
    if (!data) return null;
    const stream = keyStream(key, ivHex, counter, data.length);
    const out = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) out[i] = data[i] ^ stream[i];
    return utf8Decode(out);
}

// 每个条目的两段密文用不同计数器，同一条目里名称和密钥不会共用一个密钥流。
function itemCounters(vault, index) {
    const seq = Number(vault.seq) > 0 ? Number(vault.seq) : 1;
    const base = seq * 1024 + index * 2;
    return { name: base, secret: base + 1 };
}

function vaultPayload(items) {
    return JSON.stringify(items.map(item => [item.n, item.a, item.d, item.p, item.s]));
}

function vaultTag(keys, vault) {
    return toHex(hmac("SHA256", keys.mac,
        utf8Encode("tag|" + VAULT_VERSION + "|" + vault.salt + "|" + vault.iv + "|" + vault.seq + "|" + vaultPayload(vault.items))));
}

function sameText(left, right) {
    return String(left == null ? "" : left) === String(right == null ? "" : right);
}

function readVault(raw) {
    if (!raw) return null;
    let obj = raw;
    if (typeof raw === "string") {
        try {
            obj = JSON.parse(raw);
        } catch (error) {
            return null;
        }
    }
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
    if (Number(obj.v) !== VAULT_VERSION) return null;
    if (typeof obj.salt !== "string" || typeof obj.iv !== "string") return null;
    if (!Array.isArray(obj.items) || typeof obj.tag !== "string") return null;
    const kdf = obj.kdf && typeof obj.kdf === "object" ? obj.kdf : {};
    return {
        v: VAULT_VERSION,
        kdf: { iter: Number(kdf.iter) > 0 ? Number(kdf.iter) : KDF_ITERATIONS },
        salt: obj.salt,
        iv: obj.iv,
        seq: Number(obj.seq) > 0 ? Number(obj.seq) : 1,
        items: obj.items,
        tag: obj.tag
    };
}

// 每次重写密文库都换 iv、递增 seq，并整体重新加密，避免密钥流重复。
function rebuildVault(keys, vault, entries, nowMs, seed) {
    const seq = Number(vault.seq) + 1;
    const iv = toHex(sha256(utf8Encode("otp-vault/iv|" + vault.salt + "|" + seq + "|" + nowMs + "|" + seed))).slice(0, 32);
    const next = { v: VAULT_VERSION, kdf: { iter: vault.kdf.iter }, salt: vault.salt, iv: iv, seq: seq, items: [], tag: "" };
    for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        const counters = itemCounters(next, i);
        next.items.push({
            n: xorText(keys.enc, iv, counters.name, entry.name),
            a: entry.algorithm,
            d: entry.digits,
            p: entry.period,
            s: xorText(keys.enc, iv, counters.secret, entry.secret)
        });
    }
    next.tag = vaultTag(keys, next);
    return next;
}

function openVault(keys, vault) {
    const entries = [];
    for (let i = 0; i < vault.items.length; i++) {
        const item = vault.items[i] || {};
        const counters = itemCounters(vault, i);
        entries.push({
            name: unxorText(keys.enc, vault.iv, counters.name, item.n) || "",
            secret: unxorText(keys.enc, vault.iv, counters.secret, item.s) || "",
            algorithm: String(item.a || "SHA1"),
            digits: Number(item.d) || 6,
            period: Number(item.p) || 30
        });
    }
    return entries;
}

function newSalt(passphrase, nowMs, seed) {
    return toHex(sha256(utf8Encode("otp-vault/salt|" + passphrase + "|" + nowMs + "|" + seed))).slice(0, 32);
}

// 密钥文件：忽略空行与 # 注释，取第一行有效内容；写成 key: xxx 也认。
function readPassphrase(source) {
    if (!source || typeof source !== "object") return "";
    if (source.status !== "ready" || typeof source.text !== "string") return "";
    const lines = source.text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
        const line = String(lines[i] || "").trim();
        if (!line || line.startsWith("#")) continue;
        const cut = line.indexOf(":");
        const value = cut > 0 && cut < 12 ? line.slice(cut + 1).trim() : line;
        return value.slice(0, 256);
    }
    return "";
}

// 设置项默认值不能留空，这里把占位文本当作“还没填”。
const SECRET_PLACEHOLDER = "在此粘贴密钥";

// 密钥列填 Base32；算法、位数、周期读同一行的选择项，otpauth:// 链接会覆盖这几项。
function parseOtp(row) {
    const text = String((row && row.secret) || "").trim();
    if (!text || text === SECRET_PLACEHOLDER) return null;
    let secret = text;
    let algorithm = String((row && row.algorithm) || "SHA1").toUpperCase().replace(/-/g, "");
    let digits = Number((row && row.digits) || 6);
    let period = Number((row && row.period) || 30);
    let name = "";
    if (/^otpauth:\/\//i.test(text)) {
        const found = /^otpauth:\/\/[^/]*\/([^?]*)\??(.*)$/i.exec(text);
        if (!found) return null;
        const path = decodeURIComponent(found[1] || "");
        name = (path.split(":").pop() || "").trim();
        const params = {};
        (found[2] || "").split("&").forEach(pair => {
            const cut = pair.indexOf("=");
            if (cut < 0) return;
            params[pair.slice(0, cut).toLowerCase()] = decodeURIComponent(pair.slice(cut + 1));
        });
        secret = params.secret || "";
        if (params.digits) digits = Number(params.digits);
        if (params.period) period = Number(params.period);
        if (params.algorithm) algorithm = String(params.algorithm).toUpperCase().replace(/-/g, "");
    }
    const key = base32Decode(secret);
    if (!key) return null;
    if (!HASHES[algorithm]) algorithm = "SHA1";
    if (digits !== 6 && digits !== 8) digits = 6;
    if (!(period >= 5 && period <= 600)) period = 30;
    return { key: key, algorithm: algorithm, digits: digits, period: period, name: name };
}

// 列表类设置可能以 JSON 字符串或已解析的数组形式传进来，两种都接。
function readAccounts(raw) {
    if (Array.isArray(raw)) return raw;
    if (typeof raw !== "string" || !raw.trim()) return [];
    try {
        const rows = JSON.parse(raw);
        return Array.isArray(rows) ? rows : [];
    } catch (error) {
        return [];
    }
}

// 到期时刻按本机时区显示；宿主给出偏移量时优先使用。
function clockText(seconds, offsetMinutes) {
    const pad = value => String(value).padStart(2, "0");
    if (typeof offsetMinutes === "number") {
        const shifted = new Date(seconds * 1000 + offsetMinutes * 60000);
        return `${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}:${pad(shifted.getUTCSeconds())}`;
    }
    const local = new Date(seconds * 1000);
    return `${pad(local.getHours())}:${pad(local.getMinutes())}:${pad(local.getSeconds())}`;
}

// 名称按字数截断（不是按码元），过长的名字仍然靠 max_width 自适应收缩。
function cleanText(value, max) {
    const chars = [...String(value || "").replace(/[\x00-\x1f\x7f-\x9f]/g, "").trim()];
    return chars.length > max ? chars.slice(0, max).join("") : chars.join("");
}

// —— 状态页画布 ——
// 每行：删除按钮 + 名称与到期时刻 + 验证码。整行可点击，点一下就把验证码复制走。

function infoCanvas(title, line1, line2) {
    const center = CARD_WIDTH / 2;
    return {
        height: 104,
        nodes: [
            { rect: [6, 6, CARD_WIDTH - 12, 92], r: 12, fill: "$card" },
            { text: title, at: [center, 38], size: 15, weight: 700, align: "center", max_width: 340 },
            { text: line1, at: [center, 62], size: 11, weight: 400, align: "center", fill: "$muted", max_width: 344 },
            { text: line2, at: [center, 80], size: 11, weight: 400, align: "center", fill: "$muted", max_width: 344 }
        ]
    };
}

// 带一个动作按钮的提示画布：用于「重置密文库」这类必须由用户明确确认的操作。
function infoCanvasWithAction(title, line1, line2, buttonText, actionId) {
    const center = CARD_WIDTH / 2;
    const width = 132;
    const left = center - width / 2;
    return {
        height: 132,
        nodes: [
            { rect: [6, 6, CARD_WIDTH - 12, 120], r: 12, fill: "$card" },
            { text: title, at: [center, 36], size: 15, weight: 700, align: "center", max_width: 340 },
            { text: line1, at: [center, 60], size: 11, weight: 400, align: "center", fill: "$muted", max_width: 344 },
            { text: line2, at: [center, 78], size: 11, weight: 400, align: "center", fill: "$muted", max_width: 344 },
            { rect: [left, 92, width, 24], r: 8, fill: "$track", hit: { action: actionId },
                hover: { fill: "$card", hint: buttonText } },
            { text: buttonText, at: [center, 108], size: 11, weight: 600, align: "center", fill: "$text" }
        ]
    };
}

function toCanvas(rows, offsetMinutes, pendingIndex, note) {
    const nodes = [];
    const shown = rows.slice(0, MAX_ROWS);
    let y = 6;
    for (let i = 0; i < shown.length; i++) {
        const item = shown[i];
        const pending = pendingIndex === item.index;
        nodes.push({
            rect: [6, y, CARD_WIDTH - 12, ROW_HEIGHT - 8], r: 10, fill: "$card",
            id: "row_" + i,
            hit: { copy: item.code }
        });
        nodes.push({
            rect: [12, y + 8, 16, 16], r: 4, fill: "#00000000",
            hit: { action: "del-" + item.index },
            hover: { fill: "$track", hint: pending ? "再点一次删除" : "删除 " + item.label }
        });
        nodes.push({ text: "×", at: [20, y + 17], size: 14, weight: 700, align: "center", fill: "$muted" });
        nodes.push({ text: item.label, at: [34, y + 16], size: 13, weight: 700, max_width: 214 });
        nodes.push({
            text: "至 " + clockText(item.end, offsetMinutes) + " 剩 " + item.remaining + " 秒",
            at: [34, y + 33], size: 10, weight: 400, fill: "$muted", max_width: 210
        });
        nodes.push({ text: item.code, at: [CARD_WIDTH - 20, y + 20], size: 22, weight: 700, align: "right" });
        y += ROW_HEIGHT;
    }
    if (rows.length > shown.length) {
        nodes.push({
            text: "还有 " + (rows.length - shown.length) + " 个账户未显示",
            at: [CARD_WIDTH / 2, y + 8], size: 11, weight: 400, align: "center", max_width: CARD_WIDTH - 24
        });
        y += 22;
    }
    if (pendingIndex !== null && pendingIndex !== undefined) {
        const target = rows.filter(row => row.index === pendingIndex)[0];
        nodes.push({
            text: "再点一次 × 删除「" + (target ? target.label : "该账户") + "」，6 秒内有效",
            at: [CARD_WIDTH / 2, y + 8], size: 11, weight: 400, align: "center", fill: "$muted", max_width: CARD_WIDTH - 24
        });
        y += 22;
    }
    if (note) {
        nodes.push({
            text: note, at: [CARD_WIDTH / 2, y + 8], size: 11, weight: 400,
            align: "center", fill: "$muted", max_width: CARD_WIDTH - 24
        });
        y += 22;
    }
    return { height: y + 4, nodes: nodes };
}

// 收起态只占岛上一个常驻小位：当前验证码（+ 账户名）。必须自绘 canvas，宿主不渲染简写形态里的 value。
function toPinned(rows) {
    if (!rows.length) return null;
    const code = String(rows[0].code || "");
    if (!code) return null;
    const label = cleanText(rows[0].label || "", 6);
    const codeX = 6;
    const labelX = codeX + code.length * 7.8 + 6;
    const width = Math.max(48, Math.min(150, Math.round(labelX + label.length * 10.4 + 4)));
    const nodes = [
        { text: code, at: [codeX, 15], size: 12.5, weight: 700, fill: "$text" }
    ];
    if (label && width > labelX + 18) {
        nodes.push({
            text: label,
            at: [labelX, 15],
            size: 10.5,
            weight: 500,
            fill: "$muted",
            max_width: width - labelX - 2
        });
    }
    return { canvas: { width: width, nodes: nodes } };
}

function storageWith(storage, vault, pending) {
    const next = {};
    Object.keys(storage || {}).forEach(key => { next[key] = storage[key]; });
    next.vault = vault;
    if (pending) next.pending = pending;
    else delete next.pending;
    return next;
}

function stateResult(canvas, storage) {
    return { canvas: canvas, pinned: null, storage: storage };
}

function refresh(input) {
    input = input || {};
    const settings = input.settings || {};
    const storage = input.storage && typeof input.storage === "object" ? input.storage : {};
    const nowMs = typeof input.now === "number" && input.now > 0 ? input.now : Date.now();
    const seconds = Math.floor(nowMs / 1000);
    const offsetMinutes = input.tz && typeof input.tz.offset_minutes === "number"
        ? input.tz.offset_minutes
        : null;
    const actionId = input.action && typeof input.action === "object" ? String(input.action.id || "") : "";
    const passphrase = readPassphrase(input.source);
    const vault = readVault(storage.vault);

    // 换了密钥文件、旧密文库打不开时需要一条自救路径：两次点击才真正清空。
    if (actionId === "reset" && vault) {
        const reset = storage.pending && storage.pending.reset ? storage.pending.reset : null;
        if (reset && nowMs - Number(reset.at) <= PENDING_DELETE_MS) {
            return stateResult(infoCanvas("密文库已清空",
                "在设置里重新填账户与密钥",
                "授权新的密钥文件后会重新加密入库"), storageWith(storage, null, null));
        }
        return stateResult(infoCanvasWithAction("确定清空密文库？",
            "旧密文会立刻删除，无法恢复",
            "点下面的按钮再确认一次", "确认清空", "reset"),
            storageWith(storage, vault, { reset: { at: nowMs } }));
    }

    // 设置里还留着明文的行：密钥文件可用时立即加密并入密文库。
    const plain = [];
    readAccounts(settings.accounts).forEach(row => {
        const otp = parseOtp(row);
        if (!otp) return;
        plain.push({
            name: cleanText((row && row.name) || otp.name || "账户", 24) || "账户",
            secret: String((row && row.secret) || "").trim(),
            algorithm: otp.algorithm,
            digits: otp.digits,
            period: otp.period
        });
    });

    let entries = [];
    let nextVault = vault;
    let nextStorage = storage;
    let note = "";

    if (plain.length && !vault && !passphrase) {
        return stateResult(infoCanvas("密钥还没加密",
            "发现 " + plain.length + " 个明文密钥，先授权密钥文件",
            "设置 → 插件 → 已安装 → 授权数据源 → 选择存放密钥的 txt"), nextStorage);
    }

    if (plain.length) {
        let keys;
        if (!nextVault) {
            const seed = plain.map(item => item.name + item.secret).join("|");
            const salt = newSalt(passphrase, nowMs, seed);
            keys = deriveKeys(passphrase, salt, KDF_ITERATIONS);
            nextVault = { v: VAULT_VERSION, kdf: { iter: KDF_ITERATIONS }, salt: salt, iv: "", seq: 0, items: [], tag: "" };
            entries = plain.slice();
            nextVault = rebuildVault(keys, nextVault, entries, nowMs, seed);
            note = "已加密 " + plain.length + " 个密钥，请到设置里清空密钥列";
        } else {
            keys = deriveKeys(passphrase, nextVault.salt, nextVault.kdf.iter);
            if (vaultTag(keys, nextVault) !== nextVault.tag) {
                return stateResult(infoCanvas("密钥文件对不上",
                    "这份文件与已保存的密文库不匹配",
                    "换回原来的密钥文件，或在设置里清空账户后重新录入"), nextStorage);
            }
            const merged = openVault(keys, nextVault);
            const seen = {};
            for (let i = 0; i < merged.length; i++) seen[merged[i].name] = i;
            for (let i = 0; i < plain.length; i++) {
                const item = plain[i];
                if (seen[item.name] === undefined) {
                    merged.push(item);
                } else {
                    merged[seen[item.name]] = item;
                }
            }
            entries = merged;
            const seed = plain.map(item => item.name + item.secret).join("|");
            nextVault = rebuildVault(keys, nextVault, entries, nowMs, seed);
            note = "已把 " + plain.length + " 个密钥并入密文库，请在设置里清空密钥列";
        }
        nextStorage = storageWith(storage, nextVault, null);
    } else if (nextVault) {
        if (!passphrase) {
            return stateResult(infoCanvasWithAction("密文库已锁定",
                "授权密钥文件后显示验证码",
                "换过密钥文件了？可以清空密文库重来", "清空密文库", "reset"), nextStorage);
        }
        const keys = deriveKeys(passphrase, nextVault.salt, nextVault.kdf.iter);
        if (vaultTag(keys, nextVault) !== nextVault.tag) {
            return stateResult(infoCanvasWithAction("密钥文件对不上",
                "这份文件与已保存的密文库不匹配",
                "换回原来的文件，或清空密文库重新录入", "清空密文库", "reset"), nextStorage);
        }
        entries = openVault(keys, nextVault);
    } else {
        return stateResult(infoCanvas("还没有可用账户",
            "授权密钥文件，再在设置里填名称与 Base32 密钥",
            "密钥会加密后保存在本机"), nextStorage);
    }

    // 删除：第一次点击记下待删条目，6 秒内再点同一个才算数。
    let pendingIndex = null;
    const pending = storage.pending && typeof storage.pending === "object" ? storage.pending : null;
    if (actionId.indexOf("del-") === 0 && nextVault) {
        const index = Number(actionId.slice(4));
        if (index >= 0 && index < entries.length) {
            if (pending && Number(pending.index) === index && nowMs - Number(pending.at) <= PENDING_DELETE_MS) {
                const keys = deriveKeys(passphrase, nextVault.salt, nextVault.kdf.iter);
                const left = entries.filter((item, at) => at !== index);
                nextVault = rebuildVault(keys, nextVault, left, nowMs, "delete" + index);
                entries = left;
                nextStorage = storageWith(storage, nextVault, null);
                note = "已删除该账户";
            } else {
                pendingIndex = index;
                nextStorage = storageWith(storage, nextVault, { index: index, at: nowMs });
            }
        }
    } else if (pending && nowMs - Number(pending.at) <= PENDING_DELETE_MS) {
        const index = Number(pending.index);
        if (index >= 0 && index < entries.length) pendingIndex = index;
        else nextStorage = storageWith(storage, nextVault, null);
    }

    // 算验证码：每次刷新都从解出的条目重新算，不依赖上次运行的结果。
    const rows = [];
    for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        const otp = parseOtp({ secret: entry.secret, algorithm: entry.algorithm, digits: entry.digits, period: entry.period });
        if (!otp) continue;
        const step = Math.floor(seconds / otp.period);
        const end = (step + 1) * otp.period;
        rows.push({
            index: i,
            label: cleanText(entry.name || otp.name || "账户", 24) || "账户",
            code: hotp(otp.algorithm, otp.key, step, otp.digits),
            period: otp.period,
            end: end,
            remaining: Math.max(0, end - seconds)
        });
    }

    if (passphrase && passphrase.length < MIN_KEY_LENGTH && rows.length) {
        note = note ? note + "；密钥偏短" : "密钥只有 " + passphrase.length + " 位，建议换成 32 位以上随机串";
    }

    if (!rows.length) {
        return stateResult(infoCanvas("密文库是空的",
            "在设置里填名称与 Base32 密钥，会自动加密后入库",
            "填过的明文行请随手清空"), nextStorage);
    }

    // 到最近一个周期边界就让宿主再刷一次，验证码换码时不用等满 60 秒。
    let nextRefresh = rows[0].end;
    for (let i = 1; i < rows.length; i++) nextRefresh = Math.min(nextRefresh, rows[i].end);
    const result = {
        canvas: toCanvas(rows, offsetMinutes, pendingIndex, note),
        pinned: toPinned(rows),
        next_refresh_at: nextRefresh,
        storage: nextStorage
    };
    return result;
}

// 画布上的点击区域（hit.copy / hit.action）要求插件声明 action 能力，这里把动作直接映射回刷新。
function action(input) {
    return refresh(input);
}
