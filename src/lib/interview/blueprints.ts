import type { ExperienceLevel, InterviewType } from './types';

export interface InterviewBlueprint {
  id: string;
  title: string;
  level: string;
  type: string;
  duration: number;
  skills: string[];
  description: string;
  experienceLevel: ExperienceLevel;
  interviewType: InterviewType;
  questionCount: number;
}

export const INTERVIEW_BLUEPRINTS: InterviewBlueprint[] = [
  {
    id: 'fullstack-senior',
    title: 'Senior Full-Stack Engineer',
    level: 'Senior',
    type: 'Technical & Architecture',
    duration: 15,
    skills: ['React', 'Next.js', 'PostgreSQL', 'WebSockets'],
    description:
      'Deep dive into full-stack architecture, state management, latency optimization, and system design.',
    experienceLevel: 'senior',
    interviewType: 'technical',
    questionCount: 7,
  },
  {
    id: 'frontend-react',
    title: 'Frontend React Specialist',
    level: 'Mid',
    type: 'Component Design & State',
    duration: 15,
    skills: ['React Hooks', 'DOM Rendering', 'Tailwind', 'Performance'],
    description:
      'Interactive conversation analyzing state machine architecture, accessibility, and real-time UI.',
    experienceLevel: 'mid',
    interviewType: 'technical',
    questionCount: 6,
  },
  {
    id: 'backend-node',
    title: 'Backend Systems Engineer',
    level: 'Senior',
    type: 'Distributed Systems',
    duration: 20,
    skills: ['Node.js', 'PostgreSQL RLS', 'Caching', 'Concurrency'],
    description:
      'Real-time drill on transactional safety, Supabase Row-Level Security, rate-limiting, and microservices.',
    experienceLevel: 'senior',
    interviewType: 'technical',
    questionCount: 8,
  },
];

export const DEFAULT_BLUEPRINT_ID = INTERVIEW_BLUEPRINTS[0].id;

export function getInterviewBlueprint(id?: string | null): InterviewBlueprint {
  return (
    INTERVIEW_BLUEPRINTS.find((blueprint) => blueprint.id === id) ??
    INTERVIEW_BLUEPRINTS[0]
  );
}
