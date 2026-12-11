"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

export function ImageField() {
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState("");

  useEffect(() => {
    const form = input.current?.form;
    const reset = () => setPreview("");
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, []);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  return (
    <>
      <label className="upload-field">
        <span>Foto del cultivo</span>
        <input ref={input} name="image" type="file" accept="image/jpeg,image/png,image/webp" required
          aria-describedby="upload-formats"
          onChange={(event) => {
            const file = event.target.files?.[0];
            setPreview(file ? URL.createObjectURL(file) : "");
          }}
        />
        <small id="upload-formats">JPEG, PNG o WebP · Hasta 10 MB</small>
      </label>
      {preview && (
        <div className="upload-preview">
          <Image src={preview} alt="Vista previa de la foto seleccionada" fill sizes="600px" unoptimized />
        </div>
      )}
    </>
  );
}
