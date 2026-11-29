# 音频素材来源与授权

全部冲击/人声素材来自 **Mixkit**，适用其 Sound Effects Free License；上线前请按 Mixkit 站点当前条款核对商用范围，且不可把素材本身作为音效包再分发。
原始预览文件保留在 `_source/`，`*.wav` 为裁剪、归一、立体声化后的成品。

| 成品文件 | 源 ID | 源标题 | 用途 |
|---|---|---|---|
| palm_soft.wav | 2151 | Soft quick punch | 轻拍主层 |
| palm_mid.wav | 2153 | Body punch quick hit | 参考/短促中档 |
| palm_hard.wav | 2143 | Hard and quick punch | 重拍主层 |
| palm_max.wav | 2155 | Impact of a strong punch | 极限力度主层 |
| crack_a.wav | 2167 | Short slap or clap | 掌根脆响 / 指序 flam |
| crack_b.wav | 2150 | Impact of a blow | 高频瞬态补充 |
| paddle_wood.wav | 2182 | Wood hard hit | 拍子木质瞬态 |
| flesh_body.wav | 2143 | Hard and quick punch | 拍子下方皮肉低频 |
| voice_gasp_a.wav | 964 | Female astonished gasp | 轻中击抽气 |
| voice_gasp_b.wav | 968 | Female surprised gasp | 轻中击抽气（备用） |
| voice_pain_a.wav | 2206 | Female exclamation of pain | 重击短痛呼 |
| voice_pain_b.wav | 2205 | Ah woman exclamation of pain | 重击痛呼（备用） |
| breath_in.wav | 2232 | Strong breathing of a person | 吸气 |
| breath_out.wav | 2232 | Strong breathing of a person | 呼气余韵 |
| cloth_slide.wav | 1898 | Cloth slide out | 丝袜/布料摩擦 |
| room_studio_ir.wav | — | image-source 合成 | 小房间卷积混响 |

重新烘焙：`python3 tools/bake_audio.py`（源 wav 需为 48 kHz）。


## 引擎实录试听
`demo_engine.wav` 由 `MediaRecorder` 从 WebAudio 主总线直录，包含四段：
裸肌（4 档力度）→ 连裤黑丝（3 档）→ 棉质平角+瑜伽裤（3 档）→ 拍子（3 档）。
