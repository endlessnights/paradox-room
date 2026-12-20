/**
 * Single photons in a Mach-Zehnder interferometer and entangled pairs behind a double slit (quantum eraser).
 */
import { slitField, type Cx } from './doubleSlit';

export type Block = 'none' | 'upper' | 'lower';
export interface MachZehnder {
  /** Share of light the first splitter reflects into the upper arm. */ R: number;
  /** Phase added in the upper arm, radians. */ phase: number;
  /** Is the second splitter in place? Its ratio mirrors the first, so one exit can be completely dark. */ second: boolean;
  /** Arm closed by an absorbing object. */ block: Block;
}
/** Probabilities: bright exit, dark exit, absorbed by the object. They always add up to 1. */
export function exits(m: MachZehnder): { bright: number; dark: number; lost: number } {
  const T = 1 - m.R, c = Math.cos(m.phase), s = Math.sin(m.phase), up = m.block === 'upper' ? 0 : Math.sqrt(m.R), lo = m.block === 'lower' ? 0 : Math.sqrt(T), lost = m.block === 'upper' ? m.R : m.block === 'lower' ? T : 0;
  if (!m.second) return { bright: lo * lo, dark: up * up, lost }; // no interference: each exit looks straight into one arm
  const r2 = Math.sqrt(T), t2 = Math.sqrt(m.R), u: Cx = [-s * up, c * up]; // upper arm picked up a factor i when reflected
  const b: Cx = [u[0] * t2, u[1] * t2 + lo * r2], d: Cx = [-u[1] * r2 + lo * t2, u[0] * r2];
  return { bright: b[0] * b[0] + b[1] * b[1], dark: d[0] * d[0] + d[1] * d[1], lost };
}
/** Share of objects found without a photon touching them, among all rounds that gave an answer (Elitzur and Vaidman). */
export const unseen = (m: MachZehnder): number => { const p = exits({ ...m, phase: 0 }), q = p.dark + p.lost; return q > 0 ? p.dark / q : 0; };

/** Entangled pair: (|L>|l> + |R>|r>) / sqrt 2. The first photon meets a screen, the partner a measurement along `theta`. Lengths are relative. */
export interface EraserSetup { a: number; d: number; lz: number }
export const ERASER: EraserSetup = { a: 1, d: 4.5, lz: 7.5 };
/**
 * Joint densities of the place x and the partner's answer (A or B). theta = 0 asks "which slit?", theta = pi/2 erases that
 * information; chi is the phase of the superposition the partner is asked about.
 */
export function joint(x: number, theta: number, chi = 0, s: EraserSetup = ERASER): { A: number; B: number } {
  const l = slitField(x, s.lz, 1, s.a, -s.d / 2), r = slitField(x, s.lz, 1, s.a, s.d / 2), c = Math.cos(theta / 2), q = Math.sin(theta / 2), e: Cx = [Math.cos(chi), -Math.sin(chi)], R: Cx = [r[0] * e[0] - r[1] * e[1], r[0] * e[1] + r[1] * e[0]], n = 1 / (2 * s.a);
  return { A: ((c * l[0] + q * R[0]) ** 2 + (c * l[1] + q * R[1]) ** 2) * n, B: ((q * l[0] - c * R[0]) ** 2 + (q * l[1] - c * R[1]) ** 2) * n };
}
