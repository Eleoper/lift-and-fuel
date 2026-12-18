import { useState, type FormEvent } from "react"
import { loadAi, saveAi, SCAN_MODELS } from "../../lib/foodScan"

export function AiSettings() {
  const [saved, setSaved] = useState(loadAi)
  const [key, setKey] = useState("")
  const [model, setModel] = useState(saved.model)
  const [msg, setMsg] = useState("")

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const k = key.trim() || saved.key
    if (!k) {
      setMsg("Paste a key first.")
      return
    }
    const next = { key: k, model }
    saveAi(next)
    setSaved(next)
    setKey("")
    setMsg("Saved on this device.")
  }

  function remove() {
    saveAi({ key: "", model })
    setSaved({ key: "", model })
    setMsg("Key removed from this device.")
  }

  return (
    <form className="box" onSubmit={handleSubmit} autoComplete="off">
      <h2>AI food scan</h2>
      <p className="note">
        Photo scans use Google's Gemini API, which has a free tier. Get a key at aistudio.google.com →
        Get API key (no billing needed). On the free tier Google may use your photos to improve its
        products, so don't scan anything private. The key stays in this browser on this device only;
        it isn't in your logs or exports, and the app doesn't save photos.
      </p>
      <div className="row">
        <div className="field" style={{ flex: "1 1 220px" }}>
          <label htmlFor="ai-key">{saved.key ? `Key saved (…${saved.key.slice(-4)})` : "API key"}</label>
          <input
            id="ai-key"
            type="password"
            value={key}
            placeholder={saved.key ? "Paste a new key to replace it" : "AIza…"}
            onChange={(e) => setKey(e.target.value)}
          />
        </div>
        <div className="field" style={{ flex: "1 1 200px" }}>
          <label htmlFor="ai-model">Model</label>
          <select id="ai-model" value={model} onChange={(e) => setModel(e.target.value)}>
            {SCAN_MODELS.map((m) => (
              <option key={m.id} value={m.id}>{m.label}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="row">
        <button className="btn primary" type="submit">Save</button>
        {saved.key && (
          <button className="btn" type="button" onClick={remove}>Remove key</button>
        )}
        {msg && <span className="status" role="status">{msg}</span>}
      </div>
    </form>
  )
}
