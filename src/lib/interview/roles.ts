export interface RoleDefinition {
  title: string;
  defaultStack: string[];
  aliases?: string[];
}

export const ROLE_CATALOGUE: RoleDefinition[] = [
  {
    title: 'Senior Full-Stack Engineer',
    defaultStack: ['React', 'Next.js', 'PostgreSQL', 'WebSockets'],
    aliases: ['Senior Full Stack Engineer', 'Full-Stack Engineer'],
  },
  {
    title: 'Frontend React Specialist',
    defaultStack: ['React Hooks', 'DOM Rendering', 'Tailwind', 'Performance'],
    aliases: ['Frontend Engineer', 'React Developer'],
  },
  {
    title: 'Backend Systems Engineer',
    defaultStack: ['Node.js', 'PostgreSQL RLS', 'Caching', 'Concurrency'],
    aliases: ['Backend Engineer', 'Backend Developer', 'Backend Dev'],
  },
  {
    title: 'Full Stack Engineer',
    defaultStack: ['TypeScript', 'React', 'Node.js', 'SQL'],
    aliases: ['Software Engineer', 'Software Development Engineer', 'SDE'],
  },
  {
    title: 'Data Engineer',
    defaultStack: ['Python', 'SQL', 'Airflow', 'Data Modeling'],
  },
  {
    title: 'DevOps Engineer',
    defaultStack: ['Docker', 'Kubernetes', 'CI/CD', 'Observability'],
  },
  {
    title: 'Mobile Engineer',
    defaultStack: ['React Native', 'Swift', 'Kotlin', 'Mobile UX'],
  },
  {
    title: 'Machine Learning Engineer',
    defaultStack: ['Python', 'PyTorch', 'Feature Engineering', 'Model Evaluation'],
  },
];

function normalizeRole(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function findRoleDefinition(title: string): RoleDefinition | undefined {
  const normalized = normalizeRole(title);
  return ROLE_CATALOGUE.find((role) => {
    if (normalizeRole(role.title) === normalized) return true;
    return (role.aliases ?? []).some((alias) => normalizeRole(alias) === normalized);
  });
}

export function defaultTechStackForRole(title: string): string[] {
  return findRoleDefinition(title)?.defaultStack ?? ['General software engineering'];
}

export function roleCatalogueTitles(): string[] {
  return ROLE_CATALOGUE.map((role) => role.title);
}
