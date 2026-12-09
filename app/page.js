'use client';
import { useState } from 'react';

const stages = ['إعدادي', 'ثانوي', 'جامعة'];

export default function Home() {
  const [stage, setStage] = useState(stages[1]);
  const [file, setFile] = useState(null);

  return (
    <main>
      <h1>ذاكر</h1>
      <p>ارفع ملف PDF، وخد ملخص وأسئلة.</p>

      <div className="stages">
        {stages.map((s) => (
          <button key={s} className={s === stage ? 'on' : ''} onClick={() => setStage(s)}>
            {s}
          </button>
        ))}
      </div>

      <label className="upload">
        {file ? file.name : 'اختار ملف PDF'}
        <input type="file" accept="application/pdf" hidden
          onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>

      <button className="go" disabled>التلخيص قريبًا</button>
    </main>
  );
}
