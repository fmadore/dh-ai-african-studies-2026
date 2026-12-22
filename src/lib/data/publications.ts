/**
 * Publications, reports and talks connected to the workshop, for /publications.
 * The position paper has its own record in position-paper-meta.ts.
 */

import { workshopInfo } from '#lib/data/workshop-info';

interface Publication {
	/** What it is, e.g. "Blog post"; shown with the language above the title. */
	type: string;
	/** Language as a reader would name it. */
	language: string;
	title: string;
	/** BCP 47 tag of the title, set only when it is not English. */
	titleLang?: string;
	authors: string;
	url: string;
	/** The call to action, e.g. "Read the article". */
	action: string;
}

/** Scholarship that cites the workshop or draws on its discussions. */
export interface CitingPublication extends Publication {
	journal: string;
	/** Volume, issue and pages, following the journal name. */
	issue: string;
	date: string;
	datetime: string;
	description: string;
}

export interface Report extends Publication {
	venue: string;
	date: string;
	datetime: string;
	description: string;
	image?: { src: string; alt: string; width: number; height: number };
}

/** The bulletin article, shown larger than the other reports. */
export interface FeaturedReport extends Report {
	subtitle: string;
	image: NonNullable<Report['image']> & { caption: string };
}

export interface ConferenceContribution {
	event: string;
	language: string;
	title: string;
	titleLang?: string;
	date: string;
	datetime: string;
	place: string;
	authors: string;
	chairs?: string;
	/** Programme text, as published by the conference. */
	abstract?: string[];
	/** Where it was given, when the event has a name in another language. */
	session?: { title: string; conference: string; lang: string };
}

export const citingPublications: CitingPublication[] = [
	{
		type: 'Journal article',
		language: 'English',
		title: 'Are We Ready Not to Know, to Unlearn, and to Learn Anew?',
		authors: 'Susan Elizabeth Gagliardi',
		journal: 'African Arts',
		issue: '59 (3): 1–9',
		date: '2026',
		datetime: '2026',
		description:
			'Gagliardi opens with the February 2026 Hanover workshop’s discussions of audience, aims and the limits of universal best practices. She draws on these exchanges to reflect on listening, multiple ways of knowing, and collaboration and restitution within the Arts Council of the African Studies Association (ACASA).',
		url: 'https://doi.org/10.1162/AFAR.a.847',
		action: 'Read the article'
	}
];

export const featuredReport: FeaturedReport = {
	type: 'Bulletin article',
	language: 'English',
	title: 'From Conversation to Co-authorship',
	subtitle: `A Workshop on Digital Humanities and AI in African Studies, ${workshopInfo.dates.full}, Herrenhausen, ${workshopInfo.location.city}`,
	authors: 'Frédérick Madore',
	venue: 'ZMO Bulletin · No. 48 · p. 10',
	date: 'May 2026',
	datetime: '2026-05',
	description:
		'A reflection on how an interdisciplinary gathering in Hanover became a collaborative writing project, bringing researchers into conversation across digital humanities, AI and African studies.',
	url: 'https://www.frederickmadore.com/publications/madore-2026-conversation-coauthorship-dh-ai',
	action: 'Read the article',
	image: {
		src: '/images/publications/zmo-bulletin-48.webp',
		alt: 'Article page from ZMO Bulletin 48, with photographs of the workshop participants and organisers.',
		width: 600,
		height: 848,
		caption: 'Article preview · ZMO Bulletin 48, p. 10'
	}
};

export const reports: Report[] = [
	{
		type: 'Blog post',
		language: 'French',
		title: 'Humanités numériques dans les études africaines, un retour sur les REAF 2026',
		titleLang: 'fr',
		authors: 'Maxine Huguet & Yanis Mokri',
		venue: 'Carnet of the Huma-Num consortium distam+ (Hypotheses)',
		date: '11 November 2026',
		datetime: '2026-11-11',
		description:
			'A review of the digital humanities sessions at REAF 2026, which discusses the position paper from the Hanover workshop and its account of AI in African studies.',
		url: 'https://doi.org/10.58079/173o1',
		action: 'Read the blog post'
	},
	{
		type: 'Blog post',
		language: 'German',
		title:
			'Charting New Territory: Digital Humanities und Künstliche Intelligenz in den African Studies',
		titleLang: 'de',
		authors: 'Frédérick Madore & Vincent Hiribarren',
		venue: 'Digital History Bielefeld',
		date: '31 March 2026',
		datetime: '2026-03-31',
		description:
			'A blog post on the Hanover workshop and the relationship between digital humanities, artificial intelligence and African studies.',
		url: 'https://doi.org/10.58079/15z9p',
		action: 'Read the blog post',
		image: {
			src: '/images/publications/digital-history-bielefeld.webp',
			alt: 'Screenshot of the Digital History Bielefeld blog post.',
			width: 800,
			height: 800
		}
	},
	{
		type: 'University news',
		language: 'English',
		title:
			'Dr Johannes Sibeko among global leaders shaping the future of digital humanities and AI',
		authors: 'Nelson Mandela University',
		venue: 'University news',
		date: '26 February 2026',
		datetime: '2026-02-26',
		description:
			'Johannes Sibeko reflects on African languages, data sovereignty and what the workshop means for the university’s Digital Humanities Hub.',
		url: 'https://news.mandela.ac.za/News/Dr-Johannes-Sibeko-among-global-leaders-shaping-th',
		action: 'Read the news story'
	}
];

export const conferenceContributions: ConferenceContribution[] = [
	{
		event: 'ASA 2026',
		language: 'English',
		title: 'Digital Humanities Projects and African Studies in the Age of AI',
		date: '3 December 2026',
		datetime: '2026-12-03',
		place: 'New Orleans, United States',
		authors: 'Cassandra Mark-Thiesen, Devon Golaszewski, James Yékú, Sarah McKee & Kọ́lá Túbọ̀sún',
		chairs: 'Susan Elizabeth Gagliardi & Oumou Sidibe',
		abstract: [
			'At the February 2026 DH&AI in African Studies workshop in Hannover, Germany, co-organized by Frederick Madore and Vincent Hiribarren, nearly thirty participants with professional and academic experience in digital humanities (DH) and / or artificial intelligence (AI) reflected on their ongoing projects. The group thought about how each DH project entails different objectives and specific audiences and also how the particularities of a project shape nuanced considerations of ownership, technical expertise, and sustainability. The group addressed the precarious nature of endangered archives and emphasized the urgency of digital preservation strategies attuned to the granular contexts of African cultural and historical records. We also reflected on African epistemological approaches to AI and considered how digital initiatives often intersect with persistent digital inequalities and access issues. The group emphasized a critical need for data sovereignty and robust AI governance as well as engaged attention to ethical dilemmas inherent in algorithmic bias and AI models.',
			'Inspired by our participation in the workshop, we have designed a three-part studio session. During the first two sessions, presenters will reflect on these topics in the context of their own experiences with DH and / or AI projects. The presenters become facilitators in the third session, leading participants in reflecting on what their own DH or AI projects in African studies might look like and important considerations to keep in mind. Participants will identify next steps they can take within the next year even if they have no funding available for their projects.'
		]
	},
	{
		event: 'REAF 2026',
		language: 'French',
		title:
			'Retour sur une note de synthèse analysant la relation entre Humanités Numériques, l’IA et les Études Africaines (Hanovre, février 2026)',
		titleLang: 'fr',
		date: '30 June 2026',
		datetime: '2026-06-30',
		place: 'Paris, France',
		authors: 'Vincent Hiribarren & Frédérick Madore',
		session: {
			title: '« Humanités numériques (DH) et IA dans les études africaines »',
			conference: '9èmes Rencontres des études africaines en France (REAF)',
			lang: 'fr'
		}
	}
];
