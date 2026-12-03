import type { ExperienceLevel, InterviewType } from './types';

export interface CompanyTemplate {
  id: string;
  company: string;
  roleTitle: string;
  blueprintId: string;
  experienceLevel: ExperienceLevel;
  interviewType: InterviewType;
  duration: number;
  questionCount: number;
  skills: string[];
  focusAreas: string[];
  description: string;
}

export const COMPANY_TEMPLATES: CompanyTemplate[] = [
  {
    id: 'google-swe',
    company: 'Google',
    roleTitle: 'Software Engineer',
    blueprintId: 'fullstack-senior',
    experienceLevel: 'senior',
    interviewType: 'technical',
    duration: 20,
    questionCount: 8,
    skills: ['Algorithms', 'Data Structures', 'System Design', 'Go'],
    focusAreas: ['coding clarity', 'scalability', 'trade-off reasoning'],
    description:
      'Google-style interview focused on algorithmic clarity, scalable design, and explicit trade-offs.',
  },
  {
    id: 'amazon-sde',
    company: 'Amazon',
    roleTitle: 'Software Development Engineer',
    blueprintId: 'backend-node',
    experienceLevel: 'mid',
    interviewType: 'mixed',
    duration: 25,
    questionCount: 8,
    skills: ['AWS', 'Distributed Systems', 'Leadership Principles', 'Java'],
    focusAreas: ['ownership', 'customer obsession', 'operational excellence'],
    description:
      'Amazon-style loop blending technical depth with Leadership Principle behaviorals.',
  },
  {
    id: 'meta-frontend',
    company: 'Meta',
    roleTitle: 'Frontend Engineer',
    blueprintId: 'frontend-react',
    experienceLevel: 'mid',
    interviewType: 'technical',
    duration: 20,
    questionCount: 7,
    skills: ['React', 'JavaScript', 'Accessibility', 'Performance'],
    focusAreas: ['UI architecture', 'performance', 'product sense'],
    description:
      'Meta-style frontend interview emphasizing component architecture, performance, and product judgment.',
  },
  {
    id: 'stripe-backend',
    company: 'Stripe',
    roleTitle: 'Backend Engineer',
    blueprintId: 'backend-node',
    experienceLevel: 'senior',
    interviewType: 'technical',
    duration: 20,
    questionCount: 8,
    skills: ['APIs', 'Idempotency', 'Payments', 'Ruby'],
    focusAreas: ['API correctness', 'failure modes', 'idempotency'],
    description:
      'Stripe-style backend interview centered on API correctness, idempotency, and failure handling.',
  },
  {
    id: 'microsoft-fullstack',
    company: 'Microsoft',
    roleTitle: 'Full-Stack Engineer',
    blueprintId: 'fullstack-senior',
    experienceLevel: 'senior',
    interviewType: 'mixed',
    duration: 25,
    questionCount: 8,
    skills: ['TypeScript', 'Azure', 'System Design', 'Collaboration'],
    focusAreas: ['design clarity', 'cross-team collaboration', 'reliability'],
    description:
      'Microsoft-style interview combining design, coding, and collaboration scenarios.',
  },
  {
    id: 'openai-ml',
    company: 'OpenAI',
    roleTitle: 'Machine Learning Engineer',
    blueprintId: 'fullstack-senior',
    experienceLevel: 'senior',
    interviewType: 'technical',
    duration: 25,
    questionCount: 8,
    skills: ['Python', 'ML Systems', 'Evaluation', 'Distributed Training'],
    focusAreas: ['model evaluation', 'data quality', 'production ML'],
    description:
      'OpenAI-style ML interview focused on evaluation, data quality, and production ML systems.',
  },
];

export function getCompanyTemplate(id?: string | null): CompanyTemplate | null {
  return COMPANY_TEMPLATES.find((template) => template.id === id) ?? null;
}
