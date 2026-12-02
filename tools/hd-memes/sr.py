"""Real-ESRGAN compact models (SRVGGNetCompact), CPU inference.

Weights are fetched by fetch-weights.sh into ./weights (not committed).
"""
import os, sys, time, torch, torch.nn as nn, torch.nn.functional as F, numpy as np
from PIL import Image, ImageSequence

WEIGHTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'weights')

class SRVGGNetCompact(nn.Module):
    def __init__(self, num_feat=64, num_conv=32, upscale=4):
        super().__init__()
        self.upscale = upscale
        body = [nn.Conv2d(3, num_feat, 3, 1, 1), nn.PReLU(num_parameters=num_feat)]
        for _ in range(num_conv):
            body += [nn.Conv2d(num_feat, num_feat, 3, 1, 1), nn.PReLU(num_parameters=num_feat)]
        body.append(nn.Conv2d(num_feat, 3 * upscale * upscale, 3, 1, 1))
        self.body = nn.ModuleList(body)
        self.upsampler = nn.PixelShuffle(upscale)
    def forward(self, x):
        out = x
        for layer in self.body:
            out = layer(out)
        out = self.upsampler(out)
        return out + F.interpolate(x, scale_factor=self.upscale, mode='nearest')

def load(kind, denoise=0.5):
    """kind: 'general' (photo/CG, denoise 0..1 blends the two checkpoints) or 'anime'."""
    if kind == 'anime':
        net = SRVGGNetCompact(64, 16, 4)
        sd = torch.load(os.path.join(WEIGHTS, 'realesr-animevideov3.pth'), map_location='cpu')
        net.load_state_dict(sd.get('params_ema', sd.get('params', sd)))
    else:
        net = SRVGGNetCompact(64, 32, 4)
        a = torch.load(os.path.join(WEIGHTS, 'realesr-general-x4v3.pth'), map_location='cpu')
        b = torch.load(os.path.join(WEIGHTS, 'realesr-general-wdn-x4v3.pth'), map_location='cpu')
        a = a.get('params_ema', a.get('params', a)); b = b.get('params_ema', b.get('params', b))
        net.load_state_dict({k: denoise * a[k] + (1 - denoise) * b[k] for k in a})
    return net.eval()

@torch.no_grad()
def upscale(net, rgb):
    x = torch.from_numpy(np.array(rgb)).float().div(255).permute(2, 0, 1).unsqueeze(0)
    # reflect-pad so the borders don't ring
    x = F.pad(x, (8, 8, 8, 8), mode='reflect')
    y = net(x)[0, :, 32:-32, 32:-32].clamp(0, 1)
    return (y.permute(1, 2, 0).numpy() * 255 + 0.5).astype(np.uint8)

def gif_frames(path):
    im = Image.open(path)
    frames, delays = [], []
    for f in ImageSequence.Iterator(im):
        frames.append(np.asarray(f.convert('RGB')).copy())
        delays.append(f.info.get('duration', 100) or 100)
    return frames, delays
