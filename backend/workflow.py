"""Read-only, deterministic analysis. Record references are input offsets."""
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
import re
from typing import TypedDict
from unicodedata import normalize

from langgraph.graph import START, END, StateGraph
from langsmith import tracing_context

IST = timezone(timedelta(hours=5, minutes=30))
RULES = {
    'वारंटी': r'वारंटी|वारन्टी|\bwarranty\b',
    'बीमा': r'बीमा|\b(insurance|premium)\b',
    'सदस्यता': r'सदस्यता|\b(subscription|membership)\b',
    'दस्तावेज़': r'पासपोर्ट|\b(passport|licen[cs]e)\b',
    'बिल': r'बिजली|बिल(?:\s|$)|\bbill\b',
}


class State(TypedDict, total=False):
    records: list
    today: str
    documents: dict
    deadlines: dict
    payments: list
    warranties: dict
    actions: list


def documents(s):
    hints = {}
    for i, r in enumerate(s['records']):
        matches = [k for k, pattern in RULES.items() if re.search(pattern, r['name'], re.I)]
        if len(matches) == 1 and matches[0] != r['kind']:
            hints[i] = matches[0]
    counts = Counter(r['kind'] for r in s['records'])
    return {'documents': {'counts': dict(counts), 'hints': hints}}


def dates(s, warranty=False):
    now = date.fromisoformat(s['today'])
    buckets = {key: [] for key in ('past', 'today', 'week', 'month', 'later')}
    for i, r in sorted(enumerate(s['records']), key=lambda x: x[1]['date']):
        if r['state'] == 'done' or (warranty and r['kind'] != 'वारंटी'):
            continue
        days = (date.fromisoformat(r['date']) - now).days
        key = next((k for n, k in [(0,'past'), (1,'today'), (8,'week'), (31,'month')]
                    if days < n), 'later')
        buckets[key].append(i)
    return buckets


def payments(s):
    groups = defaultdict(list)
    for i, r in enumerate(s['records']):
        amount = Decimal(r['amount'] or '0')
        if amount > 0 and r['kind'] in ('बिल','बीमा','सदस्यता'):
            party = normalize('NFC', r['vendor'] or r['name']).casefold()
            groups[(r['kind'], ' '.join(party.split()), amount, r['date'])].append(i)
    alerts = []
    for ids in groups.values():
        if len(ids) > 1:
            done = sum(s['records'][i]['state'] == 'done' for i in ids)
            alerts.append(dict(ids=ids, done=done))
    return {'payments': alerts}


def actions(s):
    tasks = []
    matched = {i for g in s['payments'] for i in g['ids']}
    for g in s['payments']:
        tasks.append(dict(priority=1, ids=g['ids'], reason='मिलती एंट्रियों की रसीदें जाँचें'))
    for priority, (key, ids) in enumerate(s['deadlines'].items()):
        if key == 'later':
            continue
        for i in ids:
            if i in matched:
                continue
            reason = {'बिल':'बिल की स्थिति देखें','सदस्यता':'नवीनीकरण की समीक्षा करें',
                      'बीमा':'पॉलिसी की स्थिति जाँचें','दस्तावेज़':'दस्तावेज़ की वैधता देखें',
                      'वारंटी':'वारंटी की शर्तें देखें'}[s['records'][i]['kind']]
            tasks.append(dict(priority=priority, ids=[i], reason=reason))
    return {'actions': sorted(tasks, key=lambda t: t['priority'])}


graph = StateGraph(State)
for name, fn in [('document', documents), ('deadline', lambda s: {'deadlines': dates(s)}),
                 ('payment', payments), ('warranty', lambda s: {'warranties': dates(s, True)}),
                 ('action', actions)]:
    graph.add_node(name, fn)
graph.add_edge(START, 'document')
branches = ['deadline', 'payment', 'warranty']
for branch in branches:
    graph.add_edge('document', branch)
graph.add_edge(branches, 'action')
graph.add_edge('action', END)
workflow = graph.compile()


def analyze(records, today=None):
    with tracing_context(enabled=False):
        result = workflow.invoke({'records': records, 'today': (today or datetime.now(IST).date()).isoformat()})
    result.pop('records')
    return result
