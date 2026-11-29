#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ELASTICA 音频资产烘焙脚本
=========================================================
以真实录音素材（Mixkit Free License）为底，做裁剪 / 归一 / 立体声化 /
房间脉冲响应（image-source 法）与试听带合成。

源文件：public/audio/_source/*.wav|*.mp3
产物：public/audio/*.wav（48 kHz，16-bit，PCM）
运行：python3 tools/bake_audio.py
"""
import os, json
import numpy as np
import wave

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "public", "audio", "_source")
OUT = os.path.join(ROOT, "public", "audio")
SR = 48000


def read_any(name):
    """读取 _source 下的 mp3/wav（mp3 先用 afconvert 转好同名 wav）。"""
    wav = os.path.join(SRC, name + ".wav")
    if not os.path.exists(wav):
        raise FileNotFoundError(wav + " —— 请先用 afconvert 转成 wav")
    w = wave.open(wav)
    assert w.getframerate() == SR, "源采样率必须是 48k"
    a = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
    return a


def trim(a, t0, t1, fade_in=0.002, fade_out=0.03):
    s, e = int(t0 * SR), min(len(a), int(t1 * SR))
    x = a[s:e].copy()
    x -= x.mean()
    ni, no = int(fade_in * SR), int(fade_out * SR)
    if ni > 0:
        x[:ni] *= np.linspace(0, 1, ni) ** 2
    if no > 0 and no < len(x):
        x[-no:] *= np.linspace(1, 0, no) ** 2
    return x


def peak_norm(x, target_db=-1.5):
    p = np.abs(x).max()
    if p > 0:
        x = x * (10 ** (target_db / 20) / p)
    return x


def rms_norm(x, target_db=-18.0, peak_ceiling_db=-3.0):
    r = np.sqrt(np.mean(x ** 2)) + 1e-9
    x = x * (10 ** (target_db / 20) / r)
    p = np.abs(x).max()
    if p > 10 ** (peak_ceiling_db / 20):
        x *= 10 ** (peak_ceiling_db / 20) / p
    return x


def stereo(x, pan=0.0, width=0.35):
    """等功率声像 + 轻微宽度，返回 (N,2)。"""
    xl = x * np.sqrt(0.5 * (1 - pan)) * 1.2
    xr = x * np.sqrt(0.5 * (1 + pan)) * 1.2
    m = (xl + xr) * 0.5
    d = (xl - xr) * 0.5 * width
    return np.stack([m + d, m - d], axis=1)


def write_wav(path, x):
    if x.ndim == 1:
        x = np.stack([x, x], axis=1)
    x = np.clip(x, -1, 1)
    data = (x * 32767).astype(np.int16)
    w = wave.open(path, "wb")
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(data.tobytes())
    w.close()
    print(f"  -> {os.path.basename(path)}  {len(data)/SR:.3f}s  peak={np.abs(x).max():.3f}")


# ---------------------------------------------------------------- 冲击层
print("[1] 冲击样本")
sources = {
    "palm_soft":  ("2151", 0.100, 0.300, "peak"),
    "palm_mid":   ("2153", 0.030, 0.115, "peak"),
    "palm_hard":  ("2143", 0.022, 0.300, "peak"),
    "palm_max":   ("2155", 0.070, 0.190, "peak"),
    "crack_a":    ("2167", 0.095, 0.190, "peak"),
    "crack_b":    ("2150", 0.100, 0.300, "peak"),
    "paddle_wood":("2182", 0.050, 0.160, "peak"),
    "flesh_body": ("2143", 0.022, 0.200, "peak"),
}
for name, (src, t0, t1, mode) in sources.items():
    x = trim(read_any(src), t0, t1)
    x = peak_norm(x, -1.5)
    write_wav(os.path.join(OUT, name + ".wav"), stereo(x, pan=0.0, width=0.25))

# ---------------------------------------------------------------- 人声层
print("[2] 人声反馈")
voice = {
    "voice_gasp_a": ("964", 0.155, 0.520, 0.0),
    "voice_gasp_b": ("968", 0.028, 0.420, 0.0),
    "voice_pain_a": ("2206", 0.115, 0.450, 0.0),
    "voice_pain_b": ("2205", 0.095, 0.380, 0.0),
    "breath_in":    ("2232", 0.055, 0.380, 0.0),
    "breath_out":   ("2232", 0.430, 0.760, 0.0),
}
for name, (src, t0, t1, pan) in voice.items():
    x = trim(read_any(src), t0, t1, fade_in=0.015, fade_out=0.08)
    x = rms_norm(x, -19.0, -4.0)
    write_wav(os.path.join(OUT, name + ".wav"), stereo(x, pan=pan, width=0.1))

# ---------------------------------------------------------------- 布料层
x = trim(read_any("1898"), 0.58, 1.15, fade_in=0.03, fade_out=0.12)
x = rms_norm(x, -30.0, -12.0)
write_wav(os.path.join(OUT, "cloth_slide.wav"), stereo(x, 0.0, 0.5))

# ---------------------------------------------------------------- 房间 IR
print("[3] 房间脉冲响应")
rng = np.random.default_rng(20261128)
room = np.array([4.2, 4.8, 2.7])        # 小卧室/影棚
src_pos = np.array([1.6, 1.9, 1.35])
lis_pos = np.array([2.8, 2.4, 1.25])
c = 343.0
ir_len = int(0.62 * SR)
ir = np.zeros((ir_len, 2), dtype=np.float32)

def add_tap(t, gain, pan):
    i = int(t * SR)
    if 0 <= i < ir_len - 2:
        g = gain * np.sqrt(0.5 * (1 - pan))
        ir[i, 0] += g * 0.5
        ir[i + 1, 0] += g * 0.5
        g2 = gain * np.sqrt(0.5 * (1 + pan))
        ir[i, 1] += g2 * 0.5
        ir[i + 1, 1] += g2 * 0.5

# 直接声
dist = np.linalg.norm(lis_pos - src_pos)
add_tap(dist / c, 1.0 / (dist + 1.0), 0.0)

# 1~2 阶镜像源
import itertools
for m in itertools.product([-1, 0, 1], repeat=3):
    order = sum(1 for v in m if v != 0)
    if order in (1, 2):
        m = np.array(m)
        img = np.where(m != 0, 2 * room * m - src_pos, src_pos)
        d = np.linalg.norm(lis_pos - img)
        if d <= 0.35:
            continue
        t = d / c
        if t > 0.09:
            continue
        # 墙面吸收：随反射次数衰减，高频更强（这里按宽带近似）
        g = (1.0 / (d + 1.0)) * (0.62 ** order)
        pan = np.clip((img[0] - lis_pos[0]) / 3.0, -0.8, 0.8)
        add_tap(t, g, pan)

# 晚期扩散尾（pink-ish，指数衰减 + 高频随距离衰减）
t = np.arange(ir_len) / SR
tail = rng.normal(0, 1, ir_len)
# 一阶低通模拟高频吸收
b = 0.06
lp = np.zeros(ir_len)
for i in range(1, ir_len):
    lp[i] = lp[i - 1] + b * (tail[i] - lp[i - 1])
env = np.exp(-t / 0.16) * (1 - np.exp(-t / 0.02))
env[t > 0.30] *= np.exp(-(t[t > 0.30] - 0.30) / 0.12)
for ch in range(2):
    n = rng.normal(0, 1, ir_len)
    filt = np.zeros(ir_len)
    for i in range(1, ir_len):
        filt[i] = filt[i - 1] + b * (n[i] - filt[i - 1])
    ir[:, ch] += filt * env * (0.16 if ch == 0 else 0.15)

# 整体归一并加 3ms 淡入，防止卷积开头爆音
ir[: int(0.003 * SR)] *= np.linspace(0, 1, int(0.003 * SR))[:, None]
ir = ir / (np.abs(ir).max() + 1e-9) * 0.55
write_wav(os.path.join(OUT, "room_studio_ir.wav"), ir)

# ---------------------------------------------------------------- 试听带
print("[4] 试听序列")
def place(buf, x, t, gain):
    i = int(t * SR)
    n = min(len(x), len(buf) - i)
    if n > 0:
        buf[i:i + n] += x[:n] * gain

def conv(x, ir):
    n = len(x) + len(ir) - 1
    nfft = 1 << (n - 1).bit_length()
    out = np.zeros((n, 2))
    for ch in range(2):
        X = np.fft.rfft(x[:, ch], nfft)
        H = np.fft.rfft(ir[:, ch], nfft)
        out[:, ch] = np.fft.irfft(X * H, nfft)[:n]
    return out

def read_out(name):
    w = wave.open(os.path.join(OUT, name + ".wav"))
    a = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
    return a.reshape(-1, 2)

bank = {k: read_out(k) for k in
        ["palm_soft", "palm_mid", "palm_hard", "palm_max", "crack_a", "crack_b",
         "paddle_wood", "flesh_body", "voice_gasp_a", "voice_gasp_b",
         "voice_pain_a", "voice_pain_b", "breath_in", "breath_out"]}
bankir = read_out("room_studio_ir")

total = int(9.5 * SR)
dry = np.zeros((total, 2))
seq = [
    # t, 主层, 力度增益, crack, 人声
    (0.35, "palm_soft", 0.55, 0.20, None),
    (1.55, "palm_mid", 0.72, 0.42, "voice_pain_a"),
    (2.85, "palm_hard", 0.88, 0.66, "voice_pain_b"),
    (4.10, "palm_max", 0.95, 0.80, None),
    (5.30, "paddle_wood", 0.85, 0.55, "voice_pain_a"),
    (6.45, "palm_hard", 0.80, 0.60, None),
    (7.55, "paddle_wood", 0.95, 0.70, "voice_pain_b"),
    (8.65, "palm_mid", 0.65, 0.35, None),
]
for t, main, g, cg, v in seq:
    place(dry, bank[main], t, g)
    place(dry, bank["crack_a"], t + 0.0045, cg * 0.9)
    place(dry, bank["crack_b"], t + 0.0022, cg * 0.5)
    if main == "paddle_wood":
        place(dry, bank["flesh_body"], t, 0.45)
    if v:
        place(dry, bank[v], t + 0.11, 0.55)

wet = conv(dry, bankir)[: len(dry)]
mix = dry * 0.82 + wet * 0.30
# 轻压缩
mix = np.sign(mix) * np.log1p(np.abs(mix) * 2.2) / np.log1p(2.2)
mix = peak_norm(mix, -3.0)
write_wav(os.path.join(OUT, "demo_preview.wav"), mix)

print("完成。")
