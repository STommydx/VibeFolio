import type { CareerProfile, LocaleCode, SectionKey } from '../types/career';

export const LOCALE_LABELS: Record<LocaleCode, string> = {
  en: 'English',
  'zh-Hans': '简体中文 (Simplified Chinese)',
  'zh-Hant': '繁體中文 (Traditional Chinese)',
  ja: '日本語 (Japanese)',
  ko: '한국어 (Korean)',
};

export const SECTION_HEADINGS: Record<LocaleCode, Record<SectionKey, string>> = {
  en: {
    basics: 'Summary',
    work: 'Experience',
    education: 'Education',
    skills: 'Skills',
    projects: 'Projects',
    publications: 'Publications',
    grants: 'Grants & Funding',
    teaching: 'Teaching',
    talks: 'Invited Talks',
    patents: 'Patents',
    service: 'Academic & Community Service',
    advising: 'Mentoring & Advising',
    awards: 'Honors & Awards',
    certificates: 'Certifications',
    volunteer: 'Leadership & Volunteering',
    languages: 'Languages',
    interests: 'Research Interests',
    references: 'References',
  },
  'zh-Hans': {
    basics: '个人简介',
    work: '工作经历',
    education: '教育背景',
    skills: '专业技能',
    projects: '项目经历',
    publications: '学术论文',
    grants: '科研基金',
    teaching: '教学经历',
    talks: '受邀报告',
    patents: '专利成果',
    service: '学术服务',
    advising: '学生指导',
    awards: '荣誉奖项',
    certificates: '资格证书',
    volunteer: '社会服务',
    languages: '语言能力',
    interests: '研究方向',
    references: '推荐人',
  },
  'zh-Hant': {
    basics: '個人簡介',
    work: '工作經歷',
    education: '學歷背景',
    skills: '專業技能',
    projects: '專案經歷',
    publications: '學術著作',
    grants: '研究計畫與補助',
    teaching: '教學經歷',
    talks: '受邀演講',
    patents: '專利成果',
    service: '學術服務',
    advising: '學生指導',
    awards: '榮譽與獎項',
    certificates: '專業證照',
    volunteer: '志願服務',
    languages: '語言能力',
    interests: '研究興趣',
    references: '推薦人',
  },
  ja: {
    basics: '職務要約',
    work: '職務経歴',
    education: '学歴',
    skills: 'スキル',
    projects: 'プロジェクト',
    publications: '研究業績・論文',
    grants: '研究費・助成金',
    teaching: '教育歴',
    talks: '招待講演',
    patents: '特許',
    service: '学会活動・査読',
    advising: '指導学生',
    awards: '受賞歴',
    certificates: '資格',
    volunteer: 'ボランティア',
    languages: '語学',
    interests: '研究関心',
    references: '照会先',
  },
  ko: {
    basics: '요약',
    work: '경력',
    education: '학력',
    skills: '기술 스택',
    projects: '프로젝트',
    publications: '논문 및 출판',
    grants: '연구 과제',
    teaching: '강의 경력',
    talks: '초청 강연',
    patents: '특허',
    service: '학술 봉사',
    advising: '학생 지도',
    awards: '수상 경력',
    certificates: '자격증',
    volunteer: '봉사 활동',
    languages: '언어',
    interests: '관심 분야',
    references: '추천인',
  },
};

export const CJK_REGEX =
  /[\u3000-\u303F\u3040-\u309F\u30A0-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFFEF]/;

export function containsCjk(text: string): boolean {
  return CJK_REGEX.test(text);
}

export function profileNeedsCjk(profile: CareerProfile, locale: LocaleCode): boolean {
  if (locale !== 'en') return true;
  return containsCjk(JSON.stringify(profile));
}

export function getSectionHeading(locale: LocaleCode, section: SectionKey): string {
  return SECTION_HEADINGS[locale]?.[section] ?? SECTION_HEADINGS.en[section];
}
