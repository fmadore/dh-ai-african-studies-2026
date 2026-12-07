"""Offline coverage for the ACL Anthology / arXiv / OpenAlex reference discovery pipeline."""

import argparse
import gzip
import http.client
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
import unittest.mock
import urllib.error

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from scripts import discover_references as discovery

BIB = r'''@proceedings{rail-2026-1,
    title = "Proceedings of the Seventh Workshop on Resources for {A}frican Indigenous Languages",
    year = "2026",
    url = "https://aclanthology.org/2026.rail-1.0/"
}
@inproceedings{diallo-etal-2026-bambara,
    title = "Speech Recognition for {B}ambara: a Community Dataset from {M}ali",
    author = "Diallo, Aminata  and
      Tour{\'e}, Moussa",
    booktitle = "Proceedings of the Seventh Workshop on Resources for {A}frican Indigenous Languages",
    month = may,
    year = "2026",
    url = "https://aclanthology.org/2026.rail-1.4/",
    doi = "10.18653/v1/2026.rail-1.4",
    pages = "12--20",
    abstract = "We release Bambara speech recorded with communities in Mali, Africa: 88{\%} of it is new, a 4.4{\texttimes} gain."
}
@inproceedings{smith-2026-hot,
    title = "Subject omission across {E}nglish varieties",
    author = "Smith, Jane",
    booktitle = "Proceedings of {UDW} 2026",
    year = "2026",
    url = "https://aclanthology.org/2026.udw-1.2/",
    abstract = "Southeast Asian varieties show more omission than African ones."
}
@inproceedings{old-2018-yoruba,
    title = "{Y}oruba diacritics",
    author = "Old, Author",
    booktitle = "Proceedings of an old workshop",
    year = "2018",
    url = "https://aclanthology.org/W18-0001/"
}
'''


def atom(entries, total):
    body = ''.join(f'''
  <entry>
    <id>http://arxiv.org/abs/{e['id']}v1</id>
    <published>{e['published']}T00:00:00Z</published>
    <title>{e['title']}</title>
    <summary>{e.get('summary', '')}</summary>
    <author><name>Ada Lovelace</name></author>
    <arxiv:primary_category term="cs.CL"/>
  </entry>''' for e in entries)
    return f'''<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:opensearch="http://a9.com/-/spec/opensearch/1.1/"
      xmlns:arxiv="http://arxiv.org/schemas/atom">
  <opensearch:totalResults>{total}</opensearch:totalResults>{body}
</feed>'''


class Response(io.BytesIO):
    def __init__(self, body, headers=None):
        super().__init__(body if isinstance(body, bytes) else body.encode('utf-8'))
        self.headers = headers or {}

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


class Opener:
    def __init__(self, *responses):
        self.responses = list(responses)
        self.requests = []

    def __call__(self, request, timeout):
        self.requests.append(request)
        response = self.responses.pop(0)
        if isinstance(response, Exception):
            raise response
        return response


def candidate(identifier, title, *, source='ACL Anthology', year=2026, score=12, doi=None, url=None):
    url = url or f'https://example.org/{identifier}'
    return discovery.Candidate(
        id=identifier, source=source, title=title, authors=['A B'], year=year, venue='V',
        abstract='', url=url, doi=doi, zotero_source=url, zotero_source_type='url', score=score,
        identifiers=discovery.identifiers_for(doi, url, title))


class TextTests(unittest.TestCase):
    def test_latex_becomes_unicode(self):
        self.assertEqual(
            discovery.latex_to_text(r"{\c{C}}a{\u{g}}r{\i} Tom{\'a}{\v{s}} \'{\i} Q\&A {W}olof{'}s ``hot{--}cool''"),
            'Çağrı Tomáš í Q&A Wolof’s “hot–cool”')
        self.assertEqual(discovery.latex_to_text(r'88{\%}, 4.4{\texttimes}, \emph{Ajami} and \url{https://x.org}'),
                         '88%, 4.4×, Ajami and https://x.org')
        # Zotero's own BibTeX import mangles these two ("p ensuremath< 0.05", "Yor `ub 'a").
        self.assertEqual(discovery.latex_to_text(r"p \ensuremath{<} 0.05 in Yor{\`u}b{\'a}"),
                         'p < 0.05 in Yorùbá')

    def test_keywords_match_names_and_demonyms_only(self):
        for text in ('African NLP', 'Nigerian Pidgin', 'Ghanaian radio', 'Togolese press',
                     'Maghrebi dialects', 'Fon speech', 'sub-Saharan archives'):
            self.assertTrue(discovery.keyword_hits(text), text)
        for text in ('Malicious content', 'Fonts and glyphs', 'Papua New Guinea', 'Chadwick'):
            self.assertFalse(discovery.keyword_hits(text), text)

    def test_screen_never_rejects_what_keywords_match(self):
        for text in ('Burkina Faso', 'The Ivorian press', 'AFRICAN', 'Kiswahili', "N'Ko script"):
            self.assertTrue(discovery.may_mention_africa(text), text)
        self.assertFalse(discovery.may_mention_africa('Subject omission in German'))

    def test_a_passing_mention_scores_zero(self):
        self.assertEqual(discovery.relevance('English varieties', 'more than African ones'), 0)
        self.assertGreater(discovery.relevance('Speech for Wolof', ''), 0)
        self.assertGreater(discovery.relevance('Speech', 'Wolof, Bambara and Fula in Senegal'), 0)


class AclTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.run_dir = Path(self.directory.name)

    def tearDown(self):
        self.directory.cleanup()

    def test_keeps_recent_relevant_papers_with_their_bibtex(self):
        found = list(discovery.acl_candidates(BIB, 2020))
        self.assertEqual([c.id for c in found], ['acl:2026.rail-1.4'])
        paper = found[0]
        self.assertEqual(paper.authors, ['Aminata Diallo', 'Moussa Touré'])
        self.assertEqual(paper.zotero_source_type, 'csl_json')
        [csl] = json.loads(paper.zotero_source)
        self.assertEqual(csl['type'], 'paper-conference')
        self.assertEqual(csl['id'], 'diallo-etal-2026-bambara')
        self.assertEqual(csl['author'], [{'family': 'Diallo', 'given': 'Aminata'},
                                         {'family': 'Touré', 'given': 'Moussa'}])
        self.assertEqual(csl['issued'], {'date-parts': [[2026, 5]]})
        self.assertEqual(csl['page'], '12-20')
        self.assertEqual(csl['DOI'], '10.18653/v1/2026.rail-1.4')
        # Zotero's BibTeX import would stop at the percent sign; CSL keeps the whole abstract.
        self.assertTrue(csl['abstract'].endswith('88% of it is new, a 4.4× gain.'))
        self.assertIn('acl:2026.rail-1.4', paper.identifiers)
        self.assertIn('doi:10.18653/v1/2026.rail-1.4', paper.identifiers)
        batch = discovery.batch_entry(paper, self.run_dir)
        record = Path(batch['zotero_source'])
        self.assertTrue(record.is_absolute())
        self.assertEqual(record.suffix, '.json')
        self.assertEqual(json.loads(record.read_text(encoding='utf-8')), json.loads(paper.zotero_source))

    def test_doi_with_or_without_v1_names_the_paper(self):
        for doi in ('10.18653/v1/2026.rail-1.4', '10.18653/2026.rail-1.4'):
            self.assertIn('acl:2026.rail-1.4', discovery.identifiers_for(doi=doi))

    def test_conditional_download_reuses_the_cache(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'dump.bib.gz'
            fresh = Opener(Response(gzip.compress(BIB.encode('utf-8')), {'ETag': '"v1"'}))
            self.assertIn('rail-1.4', discovery.download_acl_dump(path, opener=fresh))
            unchanged = Opener(urllib.error.HTTPError('u', 304, 'Not Modified', {}, None))
            self.assertIn('rail-1.4', discovery.download_acl_dump(path, opener=unchanged))
            self.assertEqual(unchanged.requests[0].get_header('If-none-match'), '"v1"')

    def test_a_broken_download_keeps_the_cached_dump_and_leaves_no_temp_file(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'dump.bib.gz'
            discovery.download_acl_dump(
                path, opener=Opener(Response(gzip.compress(BIB.encode('utf-8')), {'ETag': '"v1"'})))
            broken = Opener(Response(b'<html>Server error</html>', {'ETag': '"v2"'}),
                            Response(b'', {'ETag': '"v2"'}),
                            Response(gzip.compress(b''), {'ETag': '"v2"'}),
                            Response(gzip.compress(BIB.encode('utf-8'))[:200], {'ETag': '"v2"'}))
            sleeps = []
            with self.assertRaises(discovery.DiscoveryError):
                discovery.download_acl_dump(path, opener=broken, sleep=sleeps.append)
            self.assertEqual(len(sleeps), discovery.ACL_RETRIES)
            self.assertEqual(sorted(p.name for p in Path(directory).iterdir()),
                             ['dump.bib.gz', 'dump.bib.gz.etag'])
            self.assertEqual((Path(directory) / 'dump.bib.gz.etag').read_text(encoding='utf-8'), '"v1"')
            self.assertIn('rail-1.4', gzip.decompress(path.read_bytes()).decode('utf-8'))

    def test_a_transient_download_error_is_retried(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'dump.bib.gz'
            busy = urllib.error.HTTPError('u', 503, 'Unavailable', {}, None)
            opener = Opener(busy, Response(gzip.compress(BIB.encode('utf-8'))))
            sleeps = []
            self.assertIn('rail-1.4', discovery.download_acl_dump(path, opener=opener, sleep=sleeps.append))
            self.assertEqual(sleeps, [discovery.ACL_BACKOFF_SECONDS])

    def test_escaped_braces_do_not_unbalance_a_value(self):
        text = r'{An abstract with \} and \{ inside}, next'
        value, end = discovery._read_value(text, 0)
        self.assertEqual(value, r'An abstract with \} and \{ inside')
        self.assertEqual(text[end:], ', next')
        quoted = r'"Quoted \" and \} here", next'
        value, end = discovery._read_value(quoted, 0)
        self.assertEqual(value, r'Quoted \" and \} here')


class ArxivTests(unittest.TestCase):
    def test_pages_until_the_cutoff_year(self):
        page1 = atom([{'id': '2601.00001', 'published': '2026-01-05', 'title': 'Evaluating LLMs on Hausa'},
                      {'id': '2601.00002', 'published': '2026-01-04', 'title': 'Unrelated vision paper'}], 3)
        page2 = atom([{'id': '1912.00003', 'published': '2019-12-01', 'title': 'Old Yoruba paper'}], 3)
        opener = Opener(Response(page1), Response(page2))
        sleeps = []
        found = list(discovery.arxiv_candidates(2020, opener=opener, sleep=sleeps.append, log=lambda *_: None))
        self.assertEqual([c.id for c in found], ['arxiv:2601.00001'])
        self.assertEqual(found[0].zotero_source_type, 'csl_json')
        [csl] = json.loads(found[0].zotero_source)
        self.assertEqual(csl, {
            'id': 'arxiv-2601.00001', 'type': 'article', 'title': 'Evaluating LLMs on Hausa',
            'author': [{'family': 'Lovelace', 'given': 'Ada'}], 'issued': {'date-parts': [[2026, 1, 5]]},
            'publisher': 'arXiv', 'number': 'arXiv:2601.00001', 'DOI': '10.48550/arXiv.2601.00001',
            'URL': 'https://arxiv.org/abs/2601.00001'})
        self.assertEqual(sleeps, [discovery.ARXIV_DELAY_SECONDS])
        self.assertEqual(len(opener.requests), 2)

    def test_rate_limit_body_is_retried(self):
        page = atom([{'id': '2601.00001', 'published': '2026-01-05', 'title': 'Swahili corpus'}], 1)
        opener = Opener(Response('Rate exceeded.'), Response(page))
        sleeps = []
        entries, total = discovery.fetch_arxiv_page(0, opener=opener, sleep=sleeps.append)
        self.assertEqual((len(entries), total, sleeps), (1, 1, [discovery.ARXIV_BACKOFF_SECONDS]))

    def test_retry_after_is_honoured_up_to_a_cap(self):
        page = atom([{'id': '2601.00001', 'published': '2026-01-05', 'title': 'Swahili corpus'}], 1)
        throttled = urllib.error.HTTPError('u', 429, 'Too Many Requests', {'Retry-After': '9999'}, None)
        sleeps = []
        discovery.fetch_arxiv_page(0, opener=Opener(throttled, Response(page)), sleep=sleeps.append)
        self.assertEqual(sleeps, [discovery.ARXIV_MAX_WAIT_SECONDS])

    def test_an_error_page_is_not_an_empty_result(self):
        with self.assertRaises(discovery.DiscoveryError):
            discovery.parse_arxiv_feed('<feed xmlns="http://www.w3.org/2005/Atom"></feed>')

    def test_a_malformed_date_skips_one_entry_not_the_rest(self):
        page1 = atom([{'id': '2601.00001', 'published': 'unknown', 'title': 'Hausa without a date'},
                      {'id': '2601.00002', 'published': '2026-01-04', 'title': 'Evaluating LLMs on Hausa'}], 3)
        page2 = atom([{'id': '2601.00003', 'published': '2025-06-01', 'title': 'Yoruba speech corpus'}], 3)
        opener = Opener(Response(page1), Response(page2))
        found = list(discovery.arxiv_candidates(2020, opener=opener, sleep=lambda *_: None,
                                                log=lambda *_: None))
        self.assertEqual([c.id for c in found], ['arxiv:2601.00002', 'arxiv:2601.00003'])

    def test_hitting_the_result_cap_is_reported(self):
        page = atom([{'id': '2601.00001', 'published': '2026-01-05', 'title': 'Swahili corpus'}], 5)
        warnings = []
        found = list(discovery.arxiv_candidates(2020, opener=Opener(Response(page)), sleep=lambda *_: None,
                                                max_results=1, log=lambda *_: None, warnings=warnings))
        self.assertEqual(len(found), 1)
        self.assertEqual(len(warnings), 1)
        self.assertIn('capped at 1', warnings[0])

    def test_a_dropped_connection_is_retried(self):
        page = atom([{'id': '2601.00001', 'published': '2026-01-05', 'title': 'Swahili corpus'}], 1)
        opener = Opener(http.client.IncompleteRead(b'partial'), Response(page))
        sleeps = []
        entries, _ = discovery.fetch_arxiv_page(0, opener=opener, sleep=sleeps.append)
        self.assertEqual((len(entries), sleeps), (1, [discovery.ARXIV_BACKOFF_SECONDS]))


def work(number, title, *, year=2024, doi=None, abstract=None, kind='article', source=None,
         landing=None, authors=('Catherine Cymone Fourshey',)):
    """An OpenAlex work as the API returns it, with the fields the harvest selects."""
    words = (abstract or '').split()
    inverted = {}
    for position, word in enumerate(words):
        inverted.setdefault(word, []).append(position)
    return {
        'id': f'https://openalex.org/W{number}', 'doi': f'https://doi.org/{doi}' if doi else None,
        'display_name': title, 'publication_year': year, 'publication_date': f'{year}-06-01',
        'type': kind, 'authorships': [{'author': {'display_name': name}} for name in authors],
        'primary_location': {'landing_page_url': landing or (f'https://doi.org/{doi}' if doi else None),
                             'source': source},
        'biblio': {'volume': '48', 'issue': None, 'first_page': '103', 'last_page': '131'},
        'abstract_inverted_index': inverted or None,
    }


HIA = {'display_name': 'History in Africa', 'issn_l': '0361-5413', 'type': 'journal',
       'host_organization_name': 'Cambridge University Press'}


def openalex_page(works, count=None):
    return json.dumps({'meta': {'count': len(works) if count is None else count}, 'results': works})


EMPTY = openalex_page([])


class OpenAlexTests(unittest.TestCase):
    def quiet(self, opener, **options):
        return list(discovery.openalex_candidates(2020, opener=opener, sleep=options.pop('sleep', lambda _s: None),
                                                  log=lambda *_: None, **options))

    def test_queries_narrow_africa_to_digital_methods_or_dh_venues(self):
        queries = discovery.openalex_queries(2021)
        self.assertEqual(list(queries), ['humanities', 'DH journals', 'Africanist journals'])
        for name, query in queries.items():
            self.assertIn('from_publication_date:2021-01-01', query, name)
            self.assertIn('type:article|book|book-chapter|review', query, name)
            # Commas separate OpenAlex filters, so none may appear inside a search value.
            for part in query.split(','):
                self.assertRegex(part, r'^[\w.]+:', name)
        self.assertIn('primary_topic.field.id:12', queries['humanities'])
        self.assertIn('"digital humanities"', queries['humanities'])
        self.assertIn('1938-4122', queries['DH journals'])
        self.assertIn('0361-5413', queries['Africanist journals'])

    def test_abstract_is_rebuilt_from_the_inverted_index(self):
        index = {'Abstract': [0], 'Bantu': [1, 4], 'history': [2], '&amp;': [3], '<i>words</i>': [5]}
        self.assertEqual(discovery.openalex_abstract(index), 'Bantu history & Bantu words')
        self.assertEqual(discovery.openalex_abstract(None), '')

    def test_pages_by_number_and_builds_csl(self):
        first = work(4211102452, 'Leza, Sungu, and Samba: Digital Humanities and Early Bantu History',
                     year=2021, doi='10.1017/hia.2021.13', source=HIA,
                     abstract='Abstract: In 2016 we began a digital history of Bantu societies.')
        second = work(4211102453, 'Unrelated <i>digital</i> archives in Europe', doi='10.1/x')
        opener = Opener(Response(openalex_page([first], 2)), Response(openalex_page([second], 2)),
                        Response(EMPTY), Response(EMPTY))
        sleeps = []
        found = self.quiet(opener, sleep=sleeps.append)
        self.assertEqual([c.id for c in found], ['openalex:W4211102452'])
        paper = found[0]
        self.assertEqual((paper.source, paper.year, paper.venue, paper.doi),
                         ('OpenAlex', 2021, 'History in Africa', '10.1017/hia.2021.13'))
        self.assertEqual(paper.authors, ['Catherine Cymone Fourshey'])
        self.assertIn('doi:10.1017/hia.2021.13', paper.identifiers)
        self.assertIn('openalex:W4211102452', paper.identifiers)
        self.assertEqual(paper.zotero_source_type, 'csl_json')
        [csl] = json.loads(paper.zotero_source)
        self.assertEqual(csl, {
            'id': 'openalex-W4211102452', 'type': 'article-journal',
            'title': 'Leza, Sungu, and Samba: Digital Humanities and Early Bantu History',
            'author': [{'family': 'Fourshey', 'given': 'Catherine Cymone'}],
            'container-title': 'History in Africa', 'publisher': 'Cambridge University Press',
            'issued': {'date-parts': [[2021, 6, 1]]}, 'volume': '48', 'page': '103-131',
            'ISSN': '0361-5413', 'DOI': '10.1017/hia.2021.13', 'URL': 'https://doi.org/10.1017/hia.2021.13',
            'abstract': 'In 2016 we began a digital history of Bantu societies.'})
        # Two pages of the first query, then one page each for the other two.
        self.assertEqual(len(opener.requests), 4)
        self.assertEqual(sleeps, [discovery.OPENALEX_DELAY_SECONDS] * 3)
        urls = [request.full_url for request in opener.requests]
        self.assertIn('page=1&', urls[0])
        self.assertIn('page=2&', urls[1])
        # Keyless cursor paging past page one is refused (401).
        self.assertNotIn('cursor', urls[0])
        for request in opener.requests:
            self.assertTrue(request.full_url.startswith(discovery.OPENALEX_API_URL + '?'))
            self.assertNotIn('api_key', request.full_url)
            self.assertNotIn('mailto', request.full_url)
            self.assertEqual(request.get_header('User-agent'), discovery.USER_AGENT)

    def test_books_and_chapters_get_their_csl_types(self):
        ebooks = {'display_name': 'Routledge eBooks', 'type': 'ebook platform', 'host_organization_name': 'Routledge'}
        book = work(1, 'Digital Archives for African Studies', kind='book', source=ebooks, doi='10.4324/b1')
        chapter = work(2, 'Swahili manuscripts online', kind='book-chapter', source=ebooks, doi='10.4324/c2',
                       authors=('Plato',))
        found = self.quiet(Opener(Response(openalex_page([book, chapter])), Response(EMPTY), Response(EMPTY)))
        self.assertEqual([(c.venue, json.loads(c.zotero_source)[0]['type']) for c in found],
                         [('Book, Routledge', 'book'), ('Book chapter, Routledge', 'chapter')])
        for paper in found:
            self.assertNotIn('container-title', json.loads(paper.zotero_source)[0])
        self.assertEqual(json.loads(found[1].zotero_source)[0]['author'], [{'literal': 'Plato'}])

    def test_a_repository_is_neither_container_nor_publisher(self):
        zenodo = {'display_name': 'Zenodo (CERN European Organization for Nuclear Research)', 'type': 'repository',
                  'host_organization_name': 'European Organization for Nuclear Research'}
        deposit = work(7, 'African Literature in the Digital Age', kind='book', source=zenodo, doi='10.5281/z.7')
        [paper] = self.quiet(Opener(Response(openalex_page([deposit])), Response(EMPTY), Response(EMPTY)))
        [csl] = json.loads(paper.zotero_source)
        self.assertEqual(paper.venue, 'Book')
        self.assertNotIn('publisher', csl)
        self.assertNotIn('container-title', csl)

    def test_skips_acl_and_arxiv_papers_old_works_and_repeats(self):
        acl = work(1, 'Speech Recognition for Bambara', doi='10.18653/v1/2026.rail-1.4')
        acl_landing = work(2, 'Wolof parsing', landing='https://aclanthology.org/2025.x-1.2/')
        preprint = work(3, 'Hausa corpus', doi='10.48550/arXiv.2601.00001')
        old = work(4, 'Yoruba archives', year=2019)
        kept = work(5, 'Digitising the Senegal liberation registers')
        opener = Opener(Response(openalex_page([acl, acl_landing, preprint, old, kept])),
                        Response(openalex_page([kept])), Response(EMPTY))
        self.assertEqual([c.id for c in self.quiet(opener)], ['openalex:W5'])

    def test_a_failed_query_is_reported_and_the_others_still_run(self):
        outage = [urllib.error.HTTPError('u', 503, 'Unavailable', {}, None) for _ in range(5)]
        kept = work(5, 'Digitising the Senegal liberation registers')
        warnings, sleeps = [], []
        found = self.quiet(Opener(*outage, Response(openalex_page([kept])), Response(EMPTY)),
                           sleep=sleeps.append, warnings=warnings)
        self.assertEqual([c.id for c in found], ['openalex:W5'])
        self.assertEqual(len(warnings), 1)
        self.assertIn('"humanities" incomplete', warnings[0])
        self.assertEqual(sleeps[:4], [discovery.OPENALEX_BACKOFF_SECONDS * 2 ** n for n in range(4)])

    def test_retry_after_and_error_pages_are_retried(self):
        throttled = urllib.error.HTTPError('u', 429, 'Too Many Requests', {'Retry-After': '9999'}, None)
        page = openalex_page([work(5, 'Digitising the Senegal liberation registers')])
        sleeps = []
        works, total = discovery.fetch_openalex_page(
            'q', 1, opener=Opener(throttled, Response('<html>busy</html>'), Response('{"error": "x"}'),
                                    Response(page)), sleep=sleeps.append)
        self.assertEqual((len(works), total), (1, 1))
        self.assertEqual(sleeps, [discovery.OPENALEX_MAX_WAIT_SECONDS, discovery.OPENALEX_BACKOFF_SECONDS * 2,
                                  discovery.OPENALEX_BACKOFF_SECONDS * 4])

    def test_a_client_error_is_not_retried(self):
        bad = urllib.error.HTTPError('u', 400, 'Bad Request', {}, None)
        sleeps = []
        with self.assertRaises(discovery.DiscoveryError):
            discovery.fetch_openalex_page('q', 1, opener=Opener(bad), sleep=sleeps.append)
        self.assertEqual(sleeps, [])

    def test_hitting_the_result_cap_is_reported(self):
        page = openalex_page([work(5, 'Digitising the Senegal liberation registers')], 9)
        warnings = []
        found = self.quiet(Opener(Response(page), Response(EMPTY), Response(EMPTY)),
                           max_results=1, warnings=warnings)
        self.assertEqual(len(found), 1)
        self.assertEqual(len(warnings), 1)
        self.assertIn('capped at 1', warnings[0])


class SelectionTests(unittest.TestCase):
    def test_a_published_openalex_version_beats_its_arxiv_preprint(self):
        preprint = candidate('arxiv:2601.00009', 'Bambara speech', source='arXiv', doi='10.1/x',
                             url='https://arxiv.org/abs/2601.00009')
        published = candidate('openalex:W9', 'Bambara Speech', source='OpenAlex', doi='10.1/x')
        selected, _, skipped = discovery.select_candidates([preprint, published], set(), set(), 10)
        self.assertEqual(([c.id for c in selected], skipped), (['openalex:W9'], 1))

    def test_deduplicates_against_library_ledger_and_sources(self):
        acl = candidate('acl:2026.rail-1.4', 'Bambara Speech', doi='10.18653/v1/2026.rail-1.4')
        arxiv_copy = candidate('arxiv:2601.00009', 'Bambara speech!', source='arXiv',
                               url='https://arxiv.org/abs/2601.00009')
        known = candidate('arxiv:2601.00001', 'Already cited', source='arXiv',
                          url='https://arxiv.org/abs/2601.00001')
        ledgered = candidate('acl:2025.x-1.1', 'Rejected before')
        references = [{'title': 'Something else', 'URL': 'https://arxiv.org/abs/2601.00001v2'}]
        selected, available, skipped = discovery.select_candidates(
            [arxiv_copy, known, ledgered, acl], discovery.known_identifiers(references),
            {'acl:2025.x-1.1'}, 10)
        self.assertEqual([c.id for c in selected], ['acl:2026.rail-1.4'])
        self.assertEqual((available, skipped), (1, 3))

    def test_the_preprint_of_a_triaged_acl_paper_is_skipped(self):
        acl = candidate('acl:2026.x-1.1', 'AFROSCOPE: Mapping', doi='10.18653/2026.x-1.1')
        preprint = candidate('arxiv:2601.13346', 'AfroScope: mapping', source='arXiv',
                             url='https://arxiv.org/abs/2601.13346')
        ledger = {'entries': {'acl:2026.x-1.1': {'status': 'proposed', 'title': 'AFROSCOPE: Mapping'}}}
        seen = set(ledger['entries']) | {f'title:{t}' for t in discovery.ledger_titles(ledger)}
        selected, available, skipped = discovery.select_candidates([preprint, acl], set(), seen, 10)
        self.assertEqual((selected, available, skipped), ([], 0, 2))
        # Even without the ledger titles, skipping the ACL paper remembers its title.
        selected, _, _ = discovery.select_candidates([preprint, acl], set(), {'acl:2026.x-1.1'}, 10)
        self.assertEqual(selected, [])

    def test_a_reworded_preprint_gives_way_to_its_acl_version(self):
        acl = candidate('acl:2026.x-1.2', 'Nsanku: Benchmarking LLM Translation for 43 Ghanaian Languages')
        acl.authors = ['Ama Mensah', 'Kofi Boateng']
        preprint = candidate('arxiv:2605.04208', 'Nsanku: an LLM translation benchmark for 43 Ghanaian languages',
                             source='arXiv')
        preprint.authors = ['Ama Mensah']
        other = candidate('arxiv:2605.09999', 'Nsanku: LLM translation for 43 Ghanaian languages', source='arXiv')
        other.authors = ['Someone Else']
        kept, dropped = discovery.drop_preprint_twins([preprint, other, acl])
        self.assertEqual(([c.id for c in kept], dropped), (['arxiv:2605.09999', 'acl:2026.x-1.2'], 1))

    def test_authorless_papers_are_never_twins(self):
        acl = candidate('acl:2026.x-1.5', 'Nsanku: Benchmarking LLM Translation for 43 Ghanaian Languages')
        preprint = candidate('arxiv:2605.04209', 'Nsanku: an LLM translation benchmark for 43 Ghanaian languages',
                             source='arXiv')
        acl.authors, preprint.authors = [], []
        kept, dropped = discovery.drop_preprint_twins([preprint, acl])
        self.assertEqual(dropped, 0)
        self.assertEqual(len(kept), 2)

    def test_acl_upgrades_get_a_csl_file_in_the_manifest(self):
        published = discovery.acl_candidates(BIB, 2020)
        [paper] = list(published)
        upgrade = {'id': paper.id, 'title': paper.title, 'url': paper.url,
                   'preprint_title': 'x', 'preprint': 'bibliography'}
        with tempfile.TemporaryDirectory() as directory:
            manifest = discovery.write_run([], {}, 10, Path(directory) / 'run', since=2020,
                                           totals={'acl_upgrades': [upgrade]},
                                           upgrade_candidates=[paper])
            record = Path(manifest['acl_upgrades'][0]['zotero_source'])
            self.assertTrue(record.is_file())
            self.assertEqual(json.loads(record.read_text(encoding='utf-8')), json.loads(paper.zotero_source))

    def test_acl_versions_of_listed_or_proposed_preprints_are_reported(self):
        published = candidate('acl:2026.x-1.3', 'AfriVox: A Benchmark of In-the-Wild African Speech')
        unrelated = candidate('acl:2026.x-1.4', 'Hausa Morphology Revisited')
        references = [{'title': 'AfriVox: a benchmark of in-the-wild African speech',
                       'URL': 'https://arxiv.org/abs/2605.03590', 'author': [{'family': 'B', 'given': 'A'}]}]
        ledger = {'entries': {'arxiv:2601.1': {'status': 'proposed', 'title': 'Hausa morphology revisited',
                                               'zotero_key': 'K1'},
                              'arxiv:2601.2': {'status': 'rejected', 'title': 'Something else'}}}
        upgrades = discovery.acl_upgrades([published, unrelated], references, ledger)
        self.assertEqual([(u['id'], u['preprint']) for u in upgrades],
                         [('acl:2026.x-1.3', 'bibliography'), ('acl:2026.x-1.4', 'proposed as arxiv:2601.1 (Zotero K1)')])

    def test_acl_upgrades_skip_known_papers_and_other_first_authors(self):
        published = candidate('acl:2026.x-1.3', 'AfriVox: A Benchmark of In-the-Wild African Speech')
        references = [{'title': 'AfriVox: a benchmark of in-the-wild African speech',
                       'URL': 'https://arxiv.org/abs/2605.03590', 'author': [{'family': 'Other', 'given': 'X'}]}]
        ledger = {'entries': {}}
        self.assertEqual(discovery.acl_upgrades([published], references, ledger), [])
        references[0]['author'] = [{'family': 'B', 'given': 'A'}]
        # Once the ACL version is in the bibliography or the ledger, it is not reported again.
        self.assertEqual(discovery.acl_upgrades([published], references, ledger, {'acl:2026.x-1.3'}), [])
        self.assertEqual(len(discovery.acl_upgrades([published], references, ledger)), 1)

    def test_ranks_title_matches_then_recency_and_caps(self):
        items = [candidate('a', 'A', year=2026, score=3), candidate('b', 'B', year=2021, score=30),
                 candidate('c', 'C', year=2025, score=11)]
        selected, available, _ = discovery.select_candidates(items, set(), set(), 2)
        self.assertEqual([c.id for c in selected], ['c', 'b'])
        self.assertEqual(available, 3)


class RecordTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.root = Path(self.directory.name)
        self.run = self.root / 'run'
        self.ledger = self.root / 'ledger.json'
        selected = [candidate('acl:1', 'Kept'), candidate('acl:2', 'Dropped'),
                    candidate('acl:3', 'Kept but Zotero failed')]
        discovery.write_run(selected, {'Wolof': 3}, 2, self.run, since=2020, totals={})
        self.args = argparse.Namespace(run_dir=self.run, ledger=self.ledger)

    def tearDown(self):
        self.directory.cleanup()

    def decide(self, number, decisions):
        discovery.write_json(self.run / f'decisions-{number:02d}.json', decisions)

    def test_queue_then_record_proposals_rejections_and_failed_writes(self):
        self.decide(1, [
            {'id': 'acl:1', 'decision': 'include', 'score': 5, 'reason': 'Core.', 'tags': ['Wolof']},
            {'id': 'acl:2', 'decision': 'exclude', 'score': 2, 'reason': 'Narrow.'}])
        self.decide(2, [{'id': 'acl:3', 'decision': 'include', 'score': 4, 'reason': 'Useful.',
                         'tags': ['AI']}])
        first = discovery.queue(self.args, log=lambda *_: None)
        self.assertEqual(first['queued'], 2)
        rows = json.loads(Path(first['queue']).read_text(encoding='utf-8'))
        self.assertEqual([row['id'] for row in rows], ['acl:1', 'acl:3'])
        self.assertEqual(rows[0]['tags'], ['Wolof'])
        discovery.write_json(self.run / 'zotero-results-01.json', [
            {'id': 'acl:1', 'status': 'added', 'key': 'K1'},
            {'id': 'acl:3', 'status': 'failed', 'error': 'operation in progress'}])
        second = discovery.queue(self.args, log=lambda *_: None)
        self.assertTrue(second['queue'].endswith('zotero-queue-02.json'))
        self.assertEqual([row['id'] for row in json.loads(Path(second['queue']).read_text(encoding='utf-8'))],
                         ['acl:3'])

        result = discovery.record(self.args, log=lambda *_: None)
        self.assertEqual(result, {'proposed': 1, 'rejected': 1, 'retry': 1, 'duplicates': 0, 'pending': []})
        entries = json.loads(self.ledger.read_text(encoding='utf-8'))['entries']
        self.assertEqual(entries['acl:1']['status'], 'proposed')
        self.assertEqual(entries['acl:1']['zotero_key'], 'K1')
        self.assertEqual(entries['acl:2']['status'], 'rejected')
        self.assertNotIn('acl:3', entries)
        self.assertIn('Kept but Zotero failed', (self.run / 'report.md').read_text(encoding='utf-8'))

        discovery.write_json(self.run / 'zotero-results-02.json',
                             [{'id': 'acl:3', 'status': 'existing', 'key': 'K3'}])
        self.assertEqual(discovery.record(self.args, log=lambda *_: None)['proposed'], 2)
        self.assertEqual(discovery.queue(self.args, log=lambda *_: None)['queued'], 0)

    def test_rejects_results_for_unknown_papers_or_without_keys(self):
        self.decide(1, [{'id': 'acl:1', 'decision': 'include', 'score': 5, 'reason': 'Core.', 'tags': ['Wolof']},
                        {'id': 'acl:2', 'decision': 'exclude', 'score': 2, 'reason': 'Narrow.'}])
        self.decide(2, [{'id': 'acl:3', 'decision': 'exclude', 'score': 2, 'reason': 'Narrow.'}])
        for rows in ([{'id': 'acl:2', 'status': 'added', 'key': 'K2'}],
                     [{'id': 'acl:1', 'status': 'added'}],
                     [{'id': 'acl:1', 'status': 'maybe', 'key': 'K1'}]):
            discovery.write_json(self.run / 'zotero-results-01.json', rows)
            with self.subTest(rows=rows), self.assertRaises(discovery.DiscoveryError):
                discovery.record(self.args, log=lambda *_: None)

    def test_a_twin_of_a_triaged_paper_is_neither_queued_nor_proposed(self):
        # "Kept" was proposed in an earlier run under another id (its ACL version, say).
        discovery.write_json(self.ledger, {'version': 1, 'entries': {
            'acl:old': {'status': 'proposed', 'title': 'KEPT', 'date': '2026-11-01', 'score': 5}}})
        self.decide(1, [{'id': 'acl:1', 'decision': 'include', 'score': 5, 'reason': 'Core.', 'tags': ['Wolof']},
                        {'id': 'acl:2', 'decision': 'exclude', 'score': 2, 'reason': 'Narrow.'}])
        self.decide(2, [{'id': 'acl:3', 'decision': 'exclude', 'score': 2, 'reason': 'Narrow.'}])
        self.assertEqual(discovery.queue(self.args, log=lambda *_: None)['queued'], 0)
        result = discovery.record(self.args, log=lambda *_: None)
        self.assertEqual((result['duplicates'], result['proposed'], result['retry']), (1, 0, 0))
        entries = json.loads(self.ledger.read_text(encoding='utf-8'))['entries']
        self.assertEqual(entries['acl:1'], {'status': 'duplicate', 'duplicate_of': 'acl:old', 'title': 'Kept',
                                            'date': entries['acl:1']['date'], 'score': 5})
        self.assertEqual(discovery.ledger_titles({'entries': entries})['kept'], 'acl:old')

    def test_queue_numbers_follow_split_and_removed_queues(self):
        self.decide(1, [{'id': 'acl:1', 'decision': 'include', 'score': 5, 'reason': 'Core.', 'tags': ['Wolof']},
                        {'id': 'acl:2', 'decision': 'exclude', 'score': 2, 'reason': 'Narrow.'}])
        self.decide(2, [{'id': 'acl:3', 'decision': 'exclude', 'score': 1, 'reason': 'No.'}])
        for name in ('zotero-queue-01a.json', 'zotero-queue-01b.json', 'zotero-queue-03.json'):
            discovery.write_json(self.run / name, [])
        result = discovery.queue(self.args, log=lambda *_: None)
        self.assertTrue(result['queue'].endswith('zotero-queue-04.json'))

    def test_queue_waits_for_every_batch(self):
        self.decide(1, [{'id': 'acl:1', 'decision': 'exclude', 'score': 1, 'reason': 'No.'},
                        {'id': 'acl:2', 'decision': 'exclude', 'score': 1, 'reason': 'No.'}])
        self.assertEqual(discovery.queue(self.args, log=lambda *_: None)['pending'], ['batch-02.json'])

    def test_missing_decisions_leave_the_batch_pending(self):
        self.decide(1, [{'id': 'acl:1', 'decision': 'exclude', 'score': 1, 'reason': 'No.'},
                        {'id': 'acl:2', 'decision': 'exclude', 'score': 1, 'reason': 'No.'}])
        result = discovery.record(self.args, log=lambda *_: None)
        self.assertEqual(result['pending'], ['batch-02.json'])

    def test_rejects_incomplete_or_foreign_decisions(self):
        bad_sets = [
            [{'id': 'acl:1', 'decision': 'exclude', 'score': 1, 'reason': 'No.'}],
            [{'id': 'acl:1', 'decision': 'exclude', 'score': 1, 'reason': 'No.'},
             {'id': 'acl:9', 'decision': 'exclude', 'score': 1, 'reason': 'No.'}],
            [{'id': 'acl:1', 'decision': 'include', 'score': 5, 'reason': 'Yes.'},
             {'id': 'acl:2', 'decision': 'exclude', 'score': 1, 'reason': 'No.'}],
            [{'id': 'acl:1', 'decision': 'exclude', 'score': True, 'reason': 'No.'},
             {'id': 'acl:2', 'decision': 'exclude', 'score': 1, 'reason': 'No.'}],
            [{'id': 'acl:1', 'decision': 'maybe', 'score': 3, 'reason': '?'},
             {'id': 'acl:2', 'decision': 'exclude', 'score': 1, 'reason': 'No.'}],
        ]
        for decisions in bad_sets:
            self.decide(1, decisions)
            with self.subTest(decisions=decisions), self.assertRaises(discovery.DiscoveryError):
                discovery.record(self.args, log=lambda *_: None)
        self.assertFalse(self.ledger.exists())


class HarvestTests(unittest.TestCase):
    def test_offline_harvest_writes_batches_and_vocabulary(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            references = root / 'references.json'
            references.write_text(json.dumps([{'title': 'X', 'tags': ['Wolof', 'AI', 'Lu']},
                                              {'title': 'Y', 'tags': ['Wolof', 'Lu', 'Non lu']}]),
                                  encoding='utf-8')
            args = argparse.Namespace(
                references=references, ledger=root / 'ledger.json', sources={'acl'}, since=2020,
                max=10, batch_size=1, run_dir=root / 'run', cache_dir=root / 'cache')
            opener = Opener(Response(gzip.compress(BIB.encode('utf-8'))))
            manifest = discovery.harvest(args, opener=opener, log=lambda *_: None)
            self.assertEqual(manifest['selected'], 1)
            batch = json.loads((root / 'run/batch-01.json').read_text(encoding='utf-8'))
            self.assertEqual(batch[0]['id'], 'acl:2026.rail-1.4')
            vocabulary = json.loads((root / 'run/vocabulary.json').read_text(encoding='utf-8'))
            # Reading-status tags are dropped and the file keeps frequency order.
            self.assertEqual(list(vocabulary.items()), [('Wolof', 2), ('AI', 1)])
            raw = (root / 'run/vocabulary.json').read_text(encoding='utf-8')
            self.assertLess(raw.index('"Wolof"'), raw.index('"AI"'))

    def test_an_arxiv_outage_keeps_the_acl_harvest(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            references = root / 'references.json'
            references.write_text('[]', encoding='utf-8')
            args = argparse.Namespace(
                references=references, ledger=root / 'ledger.json', sources={'acl', 'arxiv'},
                since=2020, max=10, batch_size=5, run_dir=root / 'run', cache_dir=root / 'cache')
            outage = [urllib.error.HTTPError('u', 503, 'Unavailable', {}, None) for _ in range(5)]
            opener = Opener(Response(gzip.compress(BIB.encode('utf-8'))), *outage)
            manifest = discovery.harvest(args, opener=opener, sleep=lambda _s: None, log=lambda *_: None)
            self.assertEqual(manifest['selected'], 1)
            self.assertEqual(len(manifest['warnings']), 1)
            self.assertIn('arXiv incomplete', manifest['warnings'][0])

    def test_openalex_joins_the_harvest_and_leaves_acl_papers_to_acl(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            references = root / 'references.json'
            references.write_text('[]', encoding='utf-8')
            args = argparse.Namespace(
                references=references, ledger=root / 'ledger.json', sources={'acl', 'openalex'},
                since=2020, max=10, batch_size=5, run_dir=root / 'run', cache_dir=root / 'cache')
            acl_copy = work(1, 'Speech Recognition for Bambara: a Community Dataset from Mali',
                            year=2026, doi='10.18653/v1/2026.rail-1.4')
            humanities = work(2, 'Digitising the Senegal liberation registers', source=HIA)
            opener = Opener(Response(gzip.compress(BIB.encode('utf-8'))),
                            Response(openalex_page([acl_copy, humanities])), Response(EMPTY), Response(EMPTY))
            manifest = discovery.harvest(args, opener=opener, sleep=lambda _s: None, log=lambda *_: None)
            self.assertEqual(manifest['warnings'], [])
            batch = json.loads((root / 'run/batch-01.json').read_text(encoding='utf-8'))
            self.assertEqual(sorted(c['id'] for c in batch), ['acl:2026.rail-1.4', 'openalex:W2'])
            record = json.loads(Path(next(c for c in batch if c['source'] == 'OpenAlex')['zotero_source'])
                                .read_text(encoding='utf-8'))
            self.assertEqual(record[0]['id'], 'openalex-W2')

    def test_sources_option_accepts_openalex(self):
        for value in ('openalex', 'acl,arxiv,openalex'):
            with self.subTest(value=value), unittest.mock.patch.object(discovery, 'harvest') as run:
                self.assertEqual(discovery.main(['harvest', '--sources', value]), 0)
                self.assertEqual(run.call_args.args[0].sources, set(value.split(',')))
        with self.assertRaises(SystemExit), unittest.mock.patch('sys.stderr', io.StringIO()):
            discovery.main(['harvest', '--sources', 'acl,scholar'])


if __name__ == '__main__':
    unittest.main()
