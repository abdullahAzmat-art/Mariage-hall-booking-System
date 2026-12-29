# Venuora chat moderation

From the repository root in PowerShell with Python 3.12 installed, run

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r moderation/requirements.txt
.\.venv\Scripts\python.exe -m uvicorn moderation.main:app --port 8000
```

Keep the trusted Kaggle export `venuora_model_v1.joblib` at the repository root.
Joblib files can execute code when loaded. The service loads the pipeline once
per process and expects raw message text. Apply any external training-time
normalization here if the notebook used it.

Open http://127.0.0.1:8000/docs to try the API. GET /health returns status
and the model labels. POST /classify accepts a trimmed message of 1–2000
characters. Invalid input returns HTTP 422.

```powershell
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/classify -ContentType application/json -Body '{"message":"Is the hall available on Sunday?"}'
```

In the server-side chat handler, call this service before saving or broadcasting
messages from either role. Example for Node with built-in fetch inside an async handler

```js
const response = await fetch("http://127.0.0.1:8000/classify", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ message }),
  signal: AbortSignal.timeout(3000),
})
if (!response.ok) throw new Error("Message classification failed")
const result = await response.json()
if (result.allowed !== true) return { sent: false, reason: result.label }
// Save and deliver the message here.
```

Handle request failures by asking the sender to retry. SAFE allows delivery.
CONTACT_SHARING and BYPASS_ATTEMPT block delivery. Confidence is the
winning class probability. The model can miss attempts or flag genuine inquiries.
