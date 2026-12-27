import type { DeepReadonly, Employee } from '@empresa/core';
import type { EmployeeConversationProfile } from './types.ts';

/**
 * Which employees take calls, and how they sound and look (ADR-0020). Adding someone = one
 * entry here plus a profile in the runner (`apps/runner/src/conversation/profiles.ts`).
 */
const BY_ROLE: Record<
  string,
  Pick<EmployeeConversationProfile, 'profileId' | 'backgroundId' | 'voice' | 'context' | 'intro'>
> = {
  EXECUTIVE_ASSISTANT: {
    profileId: 'receptionist',
    backgroundId: 'reception',
    context: 'agenda',
    intro: 'conhece sua agenda e suas tarefas; mudanças só acontecem quando você confirma.',
    voice: {
      language: 'pt-BR',
      // Natural female pt-BR voices found on Windows, macOS, Chrome and Android.
      preferredVoiceNames: ['Francisca', 'Thalita', 'Luciana', 'Maria', 'Google português'],
      gender: 'female',
      rate: 1.04,
      pitch: 1,
    },
  },
  // The accountant (ADR-0021): the book lives on the runner, which hands it to him; what he
  // books counts at once (the director asked for no confirmation), with an undo here.
  ACCOUNTANT: {
    profileId: 'accountant',
    backgroundId: 'office',
    context: 'clock',
    intro:
      'conhece seu livro financeiro. Diga o que gastou ou recebeu: ele lança na hora e você pode desfazer.',
    voice: {
      language: 'pt-BR',
      preferredVoiceNames: ['Antonio', 'Daniel', 'Google português'],
      gender: 'male',
      rate: 1.02,
      pitch: 1,
    },
  },
  // The director's single contact for projects (ADR-0021, ADR-0022): reads the team's work,
  // the knowledge base and the code; opens projects, repositories, tasks and plans.
  PROJECT_MANAGER: {
    profileId: 'project_manager',
    backgroundId: 'office',
    context: 'team',
    intro:
      'cuida de todos os seus projetos com a equipe de IA do 1º andar: lê o código, abre projetos e repositórios e passa tarefas e planos para a equipe. Repositório e plano só com o seu "Confirmar".',
    voice: {
      language: 'pt-BR',
      preferredVoiceNames: ['Antonio', 'Daniel', 'Google português'],
      gender: 'male',
      rate: 1.04,
      pitch: 1,
    },
  },
  // HR (ADR-0022): only people — explains the team and opens job positions at once.
  RECRUITER: {
    profileId: 'recruiter',
    backgroundId: 'office',
    context: 'team',
    intro:
      'cuida das pessoas: explica quem está na equipe e abre vagas na hora (ela contrata sozinha). Projetos são com o gerente de projetos.',
    voice: {
      language: 'pt-BR',
      preferredVoiceNames: ['Francisca', 'Thalita', 'Luciana', 'Maria', 'Google português'],
      gender: 'female',
      rate: 1.04,
      pitch: 1,
    },
  },
};

export function canCall(e: Pick<DeepReadonly<Employee>, 'role' | 'employment'>): boolean {
  return e.employment === 'STAFF' && Object.hasOwn(BY_ROLE, e.role);
}

export function conversationProfileFor(
  e: DeepReadonly<Employee>,
  outfit: string,
): EmployeeConversationProfile | null {
  if (!canCall(e)) return null;
  const base = BY_ROLE[e.role];
  if (!base) return null;
  return {
    ...base,
    employeeId: e.id,
    displayName: e.name,
    role: e.role,
    look: { ...e.appearance },
    outfit,
  };
}
