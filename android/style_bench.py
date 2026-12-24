import numpy as np
import glob
import os
from PIL import Image
import tensorflow.lite as tflite

A = "app/src/main/assets"
OUT = "style_test/out"
os.makedirs(OUT, exist_ok=True)

pred = tflite.Interpreter(os.path.join(A, "style_prediction.tflite"))
pred.allocate_tensors()
trans = tflite.Interpreter(os.path.join(A, "style_transfer.tflite"))
trans.allocate_tensors()


def buf(img, size):
    img = img.convert("RGB").resize((size, size), Image.LANCZOS)
    return (np.asarray(img, dtype=np.float32) / 255.0)[None]


def run(content, style):
    pi = pred.get_input_details()
    po = pred.get_output_details()
    pred.set_tensor(pi[0]["index"], buf(style, 256))
    pred.invoke()
    bottleneck = pred.get_tensor(po[0]["index"]).astype(np.float32)
    for d in trans.get_input_details():
        if 100 in d["shape"]:
            trans.set_tensor(d["index"], bottleneck)
        else:
            trans.set_tensor(d["index"], buf(content, 384))
    trans.invoke()
    out = trans.get_tensor(trans.get_output_details()[0]["index"])[0]
    return Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8))


photos = sorted(glob.glob("style_test/*.jpg"))
styles = sorted(glob.glob(os.path.join(A, "styles", "style_*.png")))
for p in photos:
    name = os.path.splitext(os.path.basename(p))[0]
    c = Image.open(p)
    for s in styles:
        sid = os.path.splitext(os.path.basename(s))[0]
        out = run(c, Image.open(s))
        out.save(os.path.join(OUT, name + "_" + sid + ".png"))
        print(name + " " + sid + " ok", flush=True)
print("ALL_DONE")
