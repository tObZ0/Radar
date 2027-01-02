'use client';
import { useState, type ReactNode } from 'react';
import { SealScene, type Look } from './seal-scene';

const CHOICES: [Look, string][] = [['lattice', 'ML-DSA'], ['tree', 'SLH-DSA'], ['both', 'Both']];

/** The hero's rocket, and the buttons that press another mark into it. */
export function HeroSeal({ children }: { children: ReactNode }) {
  const [look, setLook] = useState<Look>('both');
  return (
    <>
      <SealScene look={look} launch />
      <div className="wrap hero-foot">
        <div>{children}</div>
        <div className="switch" role="group" aria-label="Seal shown">
          {CHOICES.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={look === id} onClick={() => setLook(id)}>{label}</button>
          ))}
        </div>
      </div>
    </>
  );
}
