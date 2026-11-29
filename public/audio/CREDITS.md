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
| voice_soft_a.wav | Freesound #621773 (CC0) | Female Sigh (DarkNightPrincess) | 轻拍柔和气声叹息 |
| voice_soft_b.wav | Freesound #377736 (CC0) | Girl sighs | 轻拍柔声轻叹 |
| voice_soft_c.wav | Freesound #241513 (CC0) | Soft female whimper | 轻中拍克制轻吟 |
| voice_gasp_a.wav | Freesound #646618 (CC0) | Female "Ah" (DarkNightPrincess) | 中击轻惊“啊~” |
| voice_gasp_b.wav | Freesound #318078 (CC0) | Whimper_Gasp_1_Female (Drkvixn91) | 中击自然抽气 |
| voice_gasp_c.wav | Freesound #534473 (CC0) | Woman breathing slice A | 中重击气声“唔~” |
| voice_pain_a.wav | Freesound #577968 (CC0) | female-hurt (birdOfTheNorth) | 重击/小黑棍克制短促吃痛 |
| voice_pain_b.wav | Freesound #534473 (CC0) | Woman breathing slice B | 重击气声余韵 |
| breath_in.wav | Freesound #513408 (CC0) | Woman Breathing ASMR 02 | 柔和近场吸气 |
| breath_out.wav | Freesound #710369 (CC0) | Female exhale_JLD | 重击后轻缓呼气余韵 |
| cloth_slide.wav | 1898 | Cloth slide out | 丝袜/布料摩擦 |
| room_studio_ir.wav | — | image-source 合成 | 小房间卷积混响 |

重新烘焙：`python3 tools/bake_audio.py`（源 wav 需为 48 kHz）。


## 引擎实录试听
`demo_engine.wav` 由 `MediaRecorder` 从 WebAudio 主总线直录，包含四段：
裸肌（4 档力度）→ 连裤黑丝（3 档）→ 棉质平角+瑜伽裤（3 档）→ 拍子（3 档）。
