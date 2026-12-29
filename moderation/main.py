from pathlib import Path
from typing import Annotated

import joblib
from fastapi import FastAPI
from pydantic import BaseModel, StringConstraints


app = FastAPI(title="Venuora Chat Moderation")
model = joblib.load(Path(__file__).resolve().parents[1] / "venuora_model_v1.joblib")
labels = model.classes_.tolist()


class Message(BaseModel):
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


@app.get("/health")
def health():
    return {"status": "ok", "labels": labels}


@app.post("/classify")
def classify(payload: Message):
    probabilities = model.predict_proba([payload.message])[0]
    index = probabilities.argmax()
    label = labels[index]
    return {
        "label": label,
        "confidence": float(probabilities[index]),
        "allowed": label == "SAFE",
    }
