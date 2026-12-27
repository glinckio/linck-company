import type { EmployeeAppearance } from '@empresa/core';

/**
 * Voice calls with employees (ADR-0020). The call is a UI experience: a 2D character drawn in
 * the browser, browser speech in and out, one runner turn per thing the director says.
 */
export type ConversationState =
  'idle' | 'listening' | 'thinking' | 'speaking' | 'interrupted' | 'error';

export type MouthPose = 'closed' | 'small' | 'open';

export interface EmployeeConversationProfile {
  /** Runner profile (the backend decides prompt, model and tools). */
  profileId: string;
  employeeId: string;
  displayName: string;
  role: string;
  /** Look of the 2D character (same data as the 3D avatar). */
  look: EmployeeAppearance;
  /** Outfit color (department). */
  outfit: string;
  backgroundId: 'reception' | 'office';
  /**
   * What the browser tells the agent: the agenda and tasks (receptionist), only the clock
   * (agents whose data lives on the runner, like the accountant) or the 1st floor's projects
   * and agent team (project manager, recruiter). Default: agenda.
   */
  context?: 'agenda' | 'clock' | 'team';
  /** First hint in the empty transcript. */
  intro?: string;
  voice: {
    language: string;
    /** Voice names to try first, in order (substring match). */
    preferredVoiceNames?: readonly string[];
    /** Female/male hint for the fallback voice choice. */
    gender?: 'female' | 'male';
    rate?: number;
    pitch?: number;
  };
}

/** Draws and animates a character. Swappable: SVG today, anything else later. */
export interface AvatarRenderer {
  setState(state: ConversationState): void;
  setMouthPose?(pose: MouthPose): void;
  /** A word (or sentence) started being spoken: a hint for the mouth. */
  pulse?(): void;
  /** Real loudness of the voice (0–1): drives the mouth directly while it arrives. */
  setLevel?(level: number): void;
  dispose(): void;
}

export type SttMode = 'local' | 'remote' | 'unavailable';

export interface SttHandlers {
  onInterim(text: string): void;
  onFinal(text: string): void;
  /** `denied`: microphone refused; others: a message for the director. */
  onError(kind: 'denied' | 'no-speech' | 'network' | 'no-mic' | 'other', detail?: string): void;
  onEnd(): void;
}

/** Speech-to-text. One turn per `start`: it ends after a pause or with `stop`. */
export interface SpeechToText {
  mode(language: string): Promise<SttMode>;
  start(language: string, handlers: SttHandlers): void;
  /** The director is done: what was heard arrives as the final result. */
  stop(): void;
  /** Stops and drops everything. */
  abort(): void;
}

export interface TtsHandlers {
  onStart(): void;
  onBoundary(): void;
  onEnd(): void;
  onError(message: string): void;
  /** Loudness of the voice right now, 0–1 (only when the audio can be analyzed). */
  onLevel?(level: number): void;
  /** Something worth telling without stopping (e.g. fell back to the browser voice). */
  onNotice?(message: string): void;
}

/** Text-to-speech. */
export interface TextToSpeech {
  available(): boolean;
  speak(text: string, voice: EmployeeConversationProfile['voice'], handlers: TtsHandlers): void;
  cancel(): void;
  /** Called on a click (user gesture): lets audio start later without being blocked. */
  prime?(): void;
  /** End of the call: release audio resources. */
  dispose?(): void;
}
