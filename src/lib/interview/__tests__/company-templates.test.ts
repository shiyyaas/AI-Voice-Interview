import { describe, it, expect } from 'vitest';
import { COMPANY_TEMPLATES, getCompanyTemplate } from '@/lib/interview/company-templates';
import { INTERVIEW_BLUEPRINTS } from '@/lib/interview/blueprints';
import { findRoleDefinition } from '@/lib/interview/roles';

describe('company templates', () => {
  it('provides unique, complete presets', () => {
    expect(COMPANY_TEMPLATES.length).toBeGreaterThanOrEqual(6);
    expect(new Set(COMPANY_TEMPLATES.map((template) => template.id)).size).toBe(
      COMPANY_TEMPLATES.length
    );
    for (const template of COMPANY_TEMPLATES) {
      expect(template.roleTitle.length).toBeGreaterThan(0);
      expect(template.skills.length).toBeGreaterThan(0);
      expect(template.duration).toBeGreaterThan(0);
      expect(template.questionCount).toBeGreaterThanOrEqual(6);
      expect(INTERVIEW_BLUEPRINTS.some((blueprint) => blueprint.id === template.blueprintId)).toBe(true);
      expect(findRoleDefinition(template.roleTitle)).toBeDefined();
    }
  });

  it('finds a template by id', () => {
    expect(getCompanyTemplate('google-swe')?.company).toBe('Google');
    expect(getCompanyTemplate('missing')).toBeNull();
  });
});
