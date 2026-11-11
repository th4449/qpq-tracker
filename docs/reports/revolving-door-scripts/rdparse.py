# Covered-position parser for LDA lobbyist rows.
# Emits links: dict(role, otype, chamber, key, raw, years)
import re, json, unicodedata

ROLE_PATTERNS = [
  # (role, regex) -- order matters: more specific first
  ('dcos', r"\b(dep(uty|\.|t|ty)?\.?|dpty\.?)\s*(chief[\s-]*of[\s-]*st(a)?ff|cos\b|c\.o\.s\.|chief\b(?!\s*(counsel|cnsl|clerk|economist|investigator|scientist))|ch\.?\s*of\s*staff)|\bd\.?c\.?o\.?s\.?\b|\bdep\.?\s*ch\.?\s*of\s*staff"),
  ('cos',  r"\b(chief[\s-]*of[\s-]*st(a)?ff|c\.o\.s\.|cos|chief of stff|ch\.?\s*of\s*staff|chief staff)\b"),
  ('sd',   r"\b((dep(uty|\.)?\s*)?(staff|stf|staf)\s*(dir(ector|\.|ectr)?|drctr)|clerk\s*(&|and)\s*staff\s*dir)"),
  ('ld',   r"\b(leg(islative|is\.?|\.)?\s*(dir(ector|\.)?|drctr)|legislation director|l\.d\.|ld|leg dir|legdir)\b"),
  ('ps',   r"\b(prof(essional|\.|f)?\s*(staf(f)?|stf)\b|psm\b|professional staffer|pro\.?\s*staffer|prof staf mem|(committee|majority|minority|cmte|comm)\s+staff\b|staff(er)?\s*[,-]?\s*(senate|house)?\s*(committee|cmte)|associate staff)"),
  ('counsel', r"\b(counsel|cnsl|coun\.|counselor|general counsel|g\.?c\.?\b|parliamentarian|legislative counsel|law clerk)"),
  ('la',   r"\b(leg(islative|is\.?|\.)?\s*(ass(istan)?t|asst|aide|aid|staff|fellow|analyst|ass't)\.?|l\.?a\.?\b|mla\b|mil\.?\s*leg|military leg|policy (advis[eo]r|director|dir\.?|aide|analyst|counsel)|legislative staff|leg staff|policy\s*adv|policy dir|health (policy|la)|economic policy|tax (policy|advisor)|appropriations (associate|director|staff)|approp\.? associate|projects? director|legislative rep)"),
  ('other', r"\b(intern(ship)?|staff\s*ass(istan)?t|staff asst|staf ass|press|communications?|comms?\b|comm dir|scheduler|scheduling|correspondent|corresp|\blc\b|field rep|district|office manager|fellow|clerk|research|floor|advisor|adviser|advsr|adv\b|liaison|caseworker|speechwriter|executive ass(istan)?t|special ass(istan)?t|coordinator|outreach|systems|receptionist|\baide\b|staff\b(?!\s*(dir|drctr))|employee|served|worked|parliamentarian|analyst|economist|investigator|counselor|secretary|assistant to|asst to|asst\.? to|projects? dir|manager)"),
  ('member', r"\b(member of (the )?(u\.?s\.? )?(congress|house)|u\.?s\.? (representative|senator|congress(man|woman))|united states (representative|senator)|former (member|congress(man|woman)|senator|u\.?s\.? rep)|^(former )?(congress(man|woman)|senator|u\.?s\.? senator|us senator|representative)(\s*[,(]|\s*\d{4}|\s*$)|member,? u\.?s\.? house|member\s*$|^member\b)"),
]
ROLE_RE = [(r, re.compile(p, re.I)) for r, p in ROLE_PATTERNS]

# tokens that look like member titles
TITLE = r"(?:(?:the\s+)?(?:former|fmr\.?|late|then-)\s+)?(?:u\.?\s?s\.?\s+)?(?:rep(?:resentatives?|s)?\.?|congress(?:man|woman|member)|cong\.|sen(?:ators?|s)?\.?|u\.?s\.? senator|speaker(?: of the house)?|(?:house |senate )?(?:majority|minority|democratic|republican|gop|dem\.?|dem) (?:leader|whip)|(?:majority|minority) (?:leader|whip)|leader|whip|chairman|chairwoman|chair|ranking member|resident commissioner|del\.|delegate)"
NAME_TOKEN = r"(?:(?:[A-Z]\.){1,3}|[A-Z][a-zA-Z'’\-]+\.?|[A-Z]\b|de|la|von|van|der|Mc[A-Z][a-z]+|O'[A-Z][a-z]+)"
NAME = r"(?:%s)(?:(?:[\s\-]+|(?<=\.))(?:%s))*(?:,?\s+(?:Jr\.?|Sr\.?|III|II|IV))?" % (NAME_TOKEN, NAME_TOKEN)
MEMBER_RE = re.compile(r"\b(%s)\s+(?:office\s+)?(?:of\s+)?(%s)" % (TITLE, NAME), re.I)
OFFICE_OF_RE = re.compile(r"\boffice of (?:(?:the\s+)?(?:former\s+)?(?:u\.?s\.?\s+)?)?(%s)\s+(%s)" % (TITLE, NAME), re.I)
# "(Hollings)" / "(Manchin)" / "(Capito)" after role; or "Member Office (Wicker)"
PAREN_NAME_RE = re.compile(r"\(((?:Sen\.|Rep\.|Senator\s|Congressman\s|Sen\s|Rep\s)?\s*[A-Z][a-zA-Z'\-]+(?:\s+[A-Z][a-zA-Z'\-]+)?)\)")
STOPWORDS = {'office','committee','cmte','comm','staff','director','assistant','counsel','chief','legislative','leg','la','ld','cos','intern','senior','deputy','policy','health','press','secretary','communications','floor','district','state','the','and','for','to','of','on','in','with','us','u.s.','house','senate','member','members','former','republican','democratic','conference','caucus','whip','leader','majority','minority','subcommittee','appropriations','budget','energy','commerce','judiciary','finance','armed','services','ways','means','agriculture','foreign','affairs','relations','natural','resources','oversight','rules','science','small','business','veterans','homeland','security','intelligence','education','labor','transportation','banking','environment','public','works','pensions','ethics','aging','indian','military','personal','personnel','special','assistant','aide','advisor','adviser','fellow','clerk','research','field','scheduler','analyst','liaison','advance','projects','manager','coordinator','ret','r','d','i','ca','tx','ny','fl','pa','il','oh','mi','ga','nc','va','wa','ma','md','co','az','mn','wi','mo','tn','in','la','al','ky','sc','or','ok','ct','ia','ms','ar','ut','ks','nv','nm','ne','wv','id','hi','me','nh','ri','mt','de','sd','nd','ak','vt','wy','dc','calif','only','lobbied','lobbying','quarter','q1','q2','q3','q4','continued','paid','summer','jan','feb','mar','apr','may','jun','jul','aug','sep','sept','oct','nov','dec','january','february','march','april','june','july','august','september','october','november','december','chairman','chair','ranking','speaker','under','act','bill','dept','department','counselor','retired','emeritus','approps','approp','aprop','ofc','plcy','psm','sba','representative','representatives','senator','senators','cmt','ctte','com','subcomm','subcmte','sub','admin','affairs','operations','ops','gop','leadership','steering','study','hispanic','black','progressive','freedom','caucus','retns','rltns','econ','economic','trade','tax','social','legal','law','general','asst','assoc','vp','ceo','government','governmental','federal','national','international','intl','ret','emerita'}

COMMITTEE_ALIASES = [
  # (key, chamber or None, regex)
  ('appropriations', None, r"\b(appropriations?|approps?\.?|aprop|appropriation)\b"),
  ('armed_services', None, r"\b(armed\s*services|hasc|sasc|armed svcs)\b"),
  ('agriculture', None, r"\b(agricultur(e|al)|\bag\.?\s*(committee|cmte|comm|cmt|ctte)|sen\.? ag\b|house ag\b|ag,? nutrition|(committee|cmte|comm) on ag\b)"),
  ('budget', None, r"\bbudget\s*(committee|cmte|comm|cmt)"),
  ('judiciary', None, r"\bjudiciary\b"),
  ('rules', None, r"\brules\s*(&|and)?\s*(admin\.?|administration)?\s*(committee|cmte|comm|cmt)?"),
  ('small_business', None, r"\bsmall\s*bus(iness|\.)?\b"),
  ('veterans', None, r"\b(veterans?'?\s*affairs|veterans'?\s*(committee|cmte)|house va committee|hvac|svac|\bva\s+committee)"),
  ('intelligence', None, r"\b(intelligence|hpsci|ssci)\b"),
  ('ethics', None, r"\bethics\s*(committee|cmte|comm)"),
  ('homeland_security', None, r"\bhomeland\b"),
  ('ways_means', 'house', r"\bways\s*(&|and)\s*means\b"),
  ('energy_commerce', 'house', r"\b(energy\s*(&|and)\s*commerce|e\s*&\s*c\b|e&c)"),
  ('financial_services', 'house', r"\b(financial\s*services|fin\.?\s*services|fin\.? svcs|hfsc)\b"),
  ('natural_resources', 'house', r"\b(natural\s*resources|house resources|resources committee|committee on resources|comm on nat(ural)? res)"),
  ('transportation', 'house', r"\b(transportation\s*(&|and)\s*infrastructure|t\s*&\s*i\b|t&i|house transportation|transportation committee|trans\./infra|public works and transportation|house cmte on transportation|house cmte\. on transportation|committee on transportation)"),
  ('oversight', 'house', r"\b(oversight|government reform|govt?'?t? reform|gov't reform)\b"),
  ('foreign_affairs', 'house', r"\b(foreign\s*affairs|international relations|hfac)\b"),
  ('education_workforce', 'house', r"\b(education\s*(&|and)\s*(the\s+)?(workforce|labor)|edu/workforce|education and workforce|ed\s*&\s*workforce|education\s*(committee|cmte)|workforce committee)"),
  ('science', 'house', r"\b(science,?\s*space|science\s*(&|and)\s*technology|science committee|house science)"),
  ('house_administration', 'house', r"\b(house administration|house admin\.?|committee on administration|committee of administration|cha\b)"),
  ('finance', 'senate', r"\bfinance\s*(committee|cmte|comm|cmt|ctte)|\bsen(ate)?\.?\s*fin(ance|\.)?\b|senate finance|committee on finance|sfc\b"),
  ('help', 'senate', r"\b(help\b|health,?\s*education,?\s*labor|health, education)"),
  ('banking', 'senate', r"\bbanking\b"),
  ('commerce', 'senate', r"\b(commerce,?\s*science|senate commerce|sen\.? commerce|commerce committee|commerce cmte|committee on commerce|sscst)\b"),
  ('energy_natural_resources', 'senate', r"\b(energy\s*(&|and)\s*natural\s*resources|senr\b|enr\b|senate energy|sen\.? energy|energy committee|comm energy)"),
  ('epw', 'senate', r"\b(environment\s*(&|and)\s*public\s*works|epw)\b"),
  ('foreign_relations', 'senate', r"\b(foreign\s*relations|sfrc|for rel comm)\b"),
  ('hsgac', 'senate', r"\b(governmental affairs|hsgac)\b"),
  ('indian_affairs', 'senate', r"\bindian affairs\b"),
  ('aging', 'senate', r"\b(special committee on aging|aging committee|committee on aging)\b"),
]
COMMITTEE_RE = [(k, ch, re.compile(p, re.I)) for k, ch, p in COMMITTEE_ALIASES]
# well-known subcommittees -> parent
SUBCOMMITTEE_ALIASES = [
  ('transportation', 'house', r"\b(highways\s*(&|and)\s*transit|railroads,?\s*pipelines|aviation subcommittee|house aviation|coast guard and maritime)"),
  ('appropriations', None, r"\b(interior,? environment|energy\s*(&|and)\s*water|labor[-,]?\s*hhs|military construction|\bcjs\b|thud\b|defense subcommittee|defense approp)"),
]
SUB_RE = [(k, ch, re.compile(p, re.I)) for k, ch, p in SUBCOMMITTEE_ALIASES]

CHAMBER_HINT_RE = [
  ('house', re.compile(r"\b(house|h\.?r\.?|hcomm|h\s+(science|judiciary|approps)|u\.?s\.? house|hse)\b", re.I)),
  ('senate', re.compile(r"\b(senate|sen\.?|u\.?s\.? senate|ssc|sen\s)\b", re.I)),
]

EXEC_RE = re.compile(r"\b(department|dept\.?|agency|administration|commission|bureau|white house|executive office|eop\b|omb\b|usda|hhs\b|epa\b|doj\b|dod\b|doe\b|dot\b|dhs\b|hud\b|fda\b|cms\b|cdc\b|ustr|treasury|federal reserve|secretary of|assistant secretary|under secretary|deputy secretary|ambassador|u\.?s\.? attorney|army|navy|air force|marine|coast guard|nasa|nsf|noaa|faa\b|fcc\b|fec\b|ftc\b|sec\b|irs\b|cbp\b|ice\b|gao\b|cbo\b|crs\b|council|board|corporation|service|office of the president|president'?s?\b|governor|schedule[- ]c|political appointee|ostp|nsc\b|nec\b|cia\b|fbi\b|sba\b|ssa\b|va\b|exim|ex-im|pbgc|ferc|nrc\b|ntia|nhtsa|fema|dol\b|doi\b|dos\b|usaid|peace corps|attorney general|solicitor|surgeon general|national security|homeland security department|u\.?s\.? trade)\b", re.I)

YEAR_RE = re.compile(r"(?:(?:\b(?:19|20)\d{2}\b)|(?:'\d{2}\b)|(?:\b\d{1,2}/(?:19|20)?\d{2}\b))")

def norm(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii','ignore').decode()
    return re.sub(r"\s+", " ", s).strip()

def split_segments(text):
    t = norm(text)
    # protect common abbreviations from the '. ' split
    t = re.sub(r"\b(Rep|Sen|Sens|Reps|Jr|Sr|Dr|Mr|Ms|Mrs|Cong|Asst|Dep|Dir|Leg|Dpty|Dept|Comm|Cmte|Approp|Approps|Prof|Pres|Sec|Adm|Admin|Assoc|Govt|Gov|Hon|St|Ret|Corr|Spec|Fin|Nat|Res|Mil|Pol|Adv|Advsr|Drctr|Cnsl|Coun|Ass|U\.S|US|Mgmt|Rltns|Svcs|Off|Ofc|Hse|Maj|Min|Rltns|Attn|Subcomm|Subcmte|Sub|Cmt|Ctte|Int|Intrn|Snr|Sr|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|Intl|Dom|Ldr|Spkr|Rep\.?s)\.", lambda m: m.group(0)[:-1] + "․", t)
    parts = re.split(r";|\s//\s|\s\|\s|\n|(?<=[a-z\)\d])\.\s+(?=[A-Z])|\s-{2}\s", t)
    out = []
    for p in parts:
        p = p.replace("․", ".")
        # split "... 2001-2003 Legislative Director, ..." on a date range followed by a capitalised role
        sub = re.split(r"(?<=\d{4})\s+(?=(?:[A-Z][a-z]+\s)?(?:Legislative|Chief|Deputy|Staff|Senior|Counsel|Professional|Press|Communications|Scheduler|Policy|Intern|Field|District|Special|Health|Military|General|LA|LD|COS|CoS)\b)", p)
        out.extend(x.strip(" ,.") for x in sub if x.strip(" ,."))
    # dedupe (filers repeat the whole string)
    seen=set(); res=[]
    for s in out:
        k=re.sub(r"[^a-z0-9]", "", s.lower())
        if k and k not in seen:
            seen.add(k); res.append(s)
    return res

def roles_in(seg):
    found=[]
    s=seg
    # avoid 'chief of staff' at an agency being read as cos: handled by office type later
    for r, rx in ROLE_RE:
        if rx.search(s):
            found.append(r)
    # dedupe/precedence
    if 'dcos' in found and 'cos' in found:
        # keep both only if 'chief of staff' appears outside the deputy phrase
        t = re.sub(r"\b(dep(uty|\.|t|ty)?\.?|dpty\.?)\s*(chief[\s-]*of[\s-]*st(a)?ff|cos\b|c\.o\.s\.|chief\b|ch\.?\s*of\s*staff)|\bd\.?c\.?o\.?s\.?\b", "", s, flags=re.I)
        if not ROLE_RE[1][1].search(t):
            found.remove('cos')
    if 'sd' in found and 'ld' in found and not re.search(r"\bleg", s, re.I):
        found.remove('ld')
    if 'ps' in found and 'ld' in found and re.search(r"prof", s, re.I) and not re.search(r"leg", s, re.I):
        found.remove('ld')
    if 'other' in found and len(found)>1 and not re.search(r"\b(intern|staff\s*ass|staff asst|press|communications?|comms?\b|scheduler|correspondent|corresp|\blc\b|field|district|office manager|fellow|clerk|research|floor|advisor|adviser|advsr|liaison|caseworker|speechwriter|executive ass|special ass|coordinator|outreach|systems|aide\b|employee|served|worked|parliamentarian|analyst|economist|investigator|counselor|secretary|assistant to|asst to|projects? dir|manager)", s, re.I): found.remove('other')
    return found or ['other']

def clean_name(n):
    n = n.strip(" ,.-")
    n = re.sub(r"\s*\((?:[A-Z]{1,2}[-–]?\d{0,2}|[RDI][-–]\s?[A-Z]{2}.*?|\d+-[A-Za-z]+|Ret\.?|retired)\)", "", n)
    toks = n.split()
    out=[]
    for t in toks:
        tl = t.lower().strip(".,")
        if tl in STOPWORDS and not (tl in ('de','la','van','von','der','del','di','da') and len(toks)>len(out)+1 and toks[len(out)+1][:1].isupper()):
            break
        out.append(t)
    name = " ".join(out).strip(" ,.-")
    name = re.sub(r"\s+(Jr\.?|Sr\.?|III|II|IV)$", "", name)
    return name

def member_refs(seg):
    refs=[]
    for m in MEMBER_RE.finditer(seg):
        title=m.group(1).lower(); name=clean_name(m.group(2))
        if not name or len(name) < 2: continue
        ch = 'house' if re.search(r"rep|congress|cong\.|speaker|del", title) else ('senate' if re.search(r"sen", title) else None)
        if 'senator' in title: ch='senate'
        refs.append((ch, name, m.group(0)))
    # plural "Sens. Kennedy & Feinstein and Rep. C. Brown" handled: MEMBER_RE catches first; add extras
    for m in re.finditer(r"\b(Sens?\.?|Reps?\.?|Senators|Representatives)\s+((?:[A-Z][a-zA-Z'\-\.]+,?\s*(?:&|and)?\s*){2,})", seg):
        ch = 'senate' if m.group(1).lower().startswith('sen') else 'house'
        if not m.group(1).lower().endswith('s') and not m.group(1).lower().endswith('s.'): continue
        for nm in re.split(r",|&|\band\b", m.group(2)):
            nm=clean_name(nm)
            if nm and len(nm)>2 and not any(nm==r[1] for r in refs):
                refs.append((ch, nm, m.group(0)))
    # "(Hollings)" style
    if not refs:
        for m in PAREN_NAME_RE.finditer(seg):
            inner=m.group(1)
            t=re.match(r"(Sen\.|Rep\.|Senator\s|Congressman\s|Sen\s|Rep\s)?\s*(.*)", inner, re.I)
            name=clean_name(t.group(2))
            if name and name.lower() not in STOPWORDS and not re.search(r"\d", name) and len(name)>2:
                ch=None
                if t.group(1): ch='senate' if t.group(1).lower().startswith('sen') else 'house'
                refs.append((ch, name, m.group(0)))
    # "Office of <Name>" with no title (e.g. "Office of Richard Shelby", "Office of Alan Mollohan")
    if not refs:
        m=re.search(r"\boffice of ([A-Z][a-zA-Z'\-]+(?:\s+[A-Z]\.)?(?:\s+[A-Z][a-zA-Z'\-]+){0,2})(?![a-z])", seg)
        if m:
            name=clean_name(m.group(1))
            if name and name.lower() not in STOPWORDS and len(name)>2: refs.append((None, name, m.group(0)))
    # "LA House Member Office (Culberson)" or "Rep <Name>" without punctuation handled above; also "COS to Joe Courtney" / "Chief of Staff to Carlos Curbelo"
    if not refs:
        m=re.search(r"\b(?:to|for|with|under)\s+((?:[A-Z][a-zA-Z'\-]+\s+){1,2}[A-Z][a-zA-Z'\-]+)\s*(?:$|,|\(|\d)", seg)
        if m:
            name=clean_name(m.group(1))
            if name and len(name.split())>=2 and name.split()[0].lower() not in STOPWORDS: refs.append((None, name, m.group(0)))
    return refs

def committee_refs(seg):
    refs=[]
    s=seg
    hint=None
    if re.search(r"\b(house|hse|h\.? ?r\.?|hcomm|u\.?s\.? house|^h\s)", s, re.I) and not re.search(r"\bwhite house\b", s, re.I): hint='house'
    if re.search(r"\b(senate|u\.?s\.? senate|\bsen\.?\s+(?:approps?|ag|commerce|energy|finance|help|judiciary|banking|epw|armed|budget|rules|small|foreign|interior|for rel|veterans|hsgac|indian|aging)|\bssc|senr|sfrc|sasc|hsgac|epw|ssci|help cmte|help committee)\b", s, re.I): hint='senate' if hint is None or re.search(r"\bsenate\b", s, re.I) else hint
    if re.search(r"\b(hasc|hpsci|hfac|hfsc|hvac)\b", s, re.I): hint='house'
    if re.search(r"\b(sasc|ssci|sfrc|svac|hsgac|senr|epw)\b", s, re.I): hint='senate'
    if not re.search(r"\b(committee|cmte|comm\.?|cmt|ctte|comm on|subcomm|subcmte|sub\.?\s*cmte|subcommittee|hasc|sasc|help|hpsci|ssci|sfrc|hfac|hfsc|hsgac|senr|epw|approps?|e&c|t&i|ways|committees|staff|counsel|clerk|fellow|intern|analyst|director|svac|hvac|cha\b|comm\b)", s, re.I):
        return refs
    for k, ch, rx in SUB_RE:
        if rx.search(s):
            refs.append((ch or hint, k, rx.search(s).group(0)))
    for k, ch, rx in COMMITTEE_RE:
        m=rx.search(s)
        if m:
            # guard: 'Energy' alone etc
            if k=='budget' and re.search(r"\bomb\b|office of management", s, re.I): continue
            if k=='appropriations' and re.search(r"approp(riations)?\.? (associate|director|staff|advisor)\b", s, re.I) and not re.search(r"committee|cmte|comm|approps\b", s, re.I): continue
            if k=='commerce' and re.search(r"\b(department|dept\.?|secretary) of commerce|commerce dep|energy (&|and) commerce|house commerce|international trade", s, re.I): continue
            if k=='rules' and not re.search(r"\b(senate|house|hse|rules (committee|cmte|comm|cmt)|rules & admin|rules and admin|comm on rules|committee on rules|rules assoc)", s, re.I): continue
            if k=='intelligence' and re.search(r"\b(national intelligence|director of national|intelligence agency|intelligence advisory|defense intelligence)", s, re.I) and not re.search(r"select committee|hpsci|ssci|committee on intelligence|intelligence committee", s, re.I): continue
            if k=='homeland_security' and re.search(r"department of homeland|dept\.? of homeland|dhs\b|homeland security department", s, re.I) and not re.search(r"committee|cmte|comm\b|house homeland|senate homeland", s, re.I): continue
            if k=='veterans' and re.search(r"department of veterans|dept\.? of (va|veterans)|veterans affairs department|\bva\b(?! committee)", s, re.I) and not re.search(r"committee|cmte|comm\b", s, re.I): continue
            if k=='agriculture' and re.search(r"department of agriculture|dept\.? of agriculture|usda", s, re.I) and not re.search(r"committee|cmte|comm\b|ctte", s, re.I): continue
            if k=='small_business' and re.search(r"small business administration|\bsba\b", s, re.I) and not re.search(r"committee|cmte|comm\b|comm on", s, re.I): continue
            if k=='ethics' and re.search(r"office of government ethics|oge\b", s, re.I): continue
            if k in ('finance',) and re.search(r"\bfinancial services\b", s, re.I): continue
            if k=='banking' and re.search(r"banking committee|banking,? housing|senate banking|banking cmte|banking subcom|banking comm", s, re.I) is None: continue
            if k=='science' and re.search(r"science foundation|science policy|science advisor|science & technology policy|ostp|science technology policy", s, re.I) and not re.search(r"committee|cmte|comm\b|subcommittee", s, re.I): continue
            if k=='oversight' and re.search(r"oversight dir|regulatory oversight|oversight and investigations subcommittee of", s, re.I) and not re.search(r"oversight (committee|cmte|comm|&|and)|house oversight|hcomm on oversight|committee on oversight", s, re.I): continue
            if k=='transportation' and re.search(r"department of transportation|dept\.? of transportation|secretary of transportation|surface transportation board|\bdot\b", s, re.I) and not re.search(r"committee|cmte|comm\b|subcommittee|t&i|t & i", s, re.I): continue
            if k=='education_workforce' and re.search(r"department of education|dept\.? of education", s, re.I) and not re.search(r"committee|cmte|comm\b", s, re.I): continue
            if k=='energy_natural_resources' and re.search(r"department of energy|dept\.? of energy|\bdoe\b|energy regulatory|energy policy analyst|energy and mineral", s, re.I) and not re.search(r"committee|cmte|comm\b|senr|\benr\b|natural resources", s, re.I): continue
            chamber = ch or hint
            refs.append((chamber, k, m.group(0)))
    # dedupe keys
    out=[]; seen=set()
    for r in refs:
        if r[1] not in seen: seen.add(r[1]); out.append(r)
    return out

def leadership_refs(seg):
    refs=[]
    if re.search(r"\bspeaker\b", seg, re.I) and not MEMBER_RE.search(seg): refs.append(('house','speaker'))
    return refs

def parse_years(seg):
    ys=[]
    for m in re.finditer(r"\b((?:19|20)\d{2})\b", seg):
        ys.append(int(m.group(1)))
    for m in re.finditer(r"'(\d{2})\b", seg):
        y=int(m.group(1)); ys.append(1900+y if y>40 else 2000+y)
    for m in re.finditer(r"\b(\d{1,2})/(\d{2})\b", seg):
        y=int(m.group(2)); ys.append(1900+y if y>40 else 2000+y)
    # bare two-digit ranges like "19-22", "07-08"
    for m in re.finditer(r"(?<![\d/])(\d{2})\s?[-–]\s?(\d{2})(?![\d/])", seg):
        a,b=int(m.group(1)),int(m.group(2))
        if a<=b or b<20:
            ys += [1900+a if a>40 else 2000+a, 1900+b if b>40 else 2000+b]
    ys=[y for y in ys if 1960<=y<=2026]
    return (min(ys), max(ys)) if ys else (None,None)

def parse(text):
    links=[]
    for seg in split_segments(text):
        roles=roles_in(seg)
        y0,y1=parse_years(seg)
        mrefs=member_refs(seg)
        crefs=committee_refs(seg)
        is_exec = bool(EXEC_RE.search(seg)) and not mrefs and not crefs
        if mrefs or crefs:
            for ch,name,raw in mrefs:
                for r in roles:
                    links.append(dict(role=r, otype='member', chamber=ch, key=name.lower(), raw=raw, seg=seg, y0=y0, y1=y1))
            for ch,k,raw in crefs:
                for r in roles:
                    rr = r
                    links.append(dict(role=rr, otype='committee', chamber=ch, key=k, raw=raw, seg=seg, y0=y0, y1=y1))
        elif 'member' in roles:
            ch = 'senate' if re.search(r"senat", seg, re.I) else ('house' if re.search(r"rep|congress|house", seg, re.I) else None)
            links.append(dict(role='member', otype='member', chamber=ch, key='self', raw=seg, seg=seg, y0=y0, y1=y1))
        elif is_exec:
            links.append(dict(role='exec', otype='exec', chamber=None, key=None, raw=seg, seg=seg, y0=y0, y1=y1))
        else:
            for ch,k in leadership_refs(seg):
                for r in roles:
                    links.append(dict(role=r, otype='leadership', chamber=ch, key=k, raw=seg, seg=seg, y0=y0, y1=y1))
    return links

if __name__=='__main__':
    import sys
    for t in sys.argv[1:]:
        for l in parse(t): print(l)

# ---- revised segmentation, validation and self-detection (override earlier defs) ----
ABBREV = r"(?:Rep|Sen|Sens|Reps|Jr|Sr|Dr|Mr|Ms|Mrs|Cong|Asst|Ass't|Dep|Dir|Leg|Legis|Dpty|Dept|Comm|Cmte|Approp|Approps|Prof|Pres|Sec|Adm|Admin|Assoc|Govt|Gov|Hon|St|Ret|Corr|Spec|Fin|Nat|Res|Mil|Pol|Adv|Advsr|Drctr|Cnsl|Coun|Ass|U\.S|US|Mgmt|Rltns|Svcs|Off|Ofc|Hse|Maj|Min|Attn|Subcomm|Subcmte|Sub|Cmt|Ctte|Int|Intrn|Snr|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|Intl|Dom|Ldr|Spkr|Exec|Sched|Com|Natl|Gen|Chf|Ch|Econ|Agric|Ag|Env|Transp|Trans|Infra|Intel|Oper|Ops|Lia|Commun|Comms|Prog|Proj|Reg|Rel|Vet|Hlth|Med|Edu|Ed|Jud|Secy|VP|Amb|Atty|Clk|Stf|Mem|Mbr|Fed|Rsch|Pub|Aff|Affs|Dev|Svc|Serv|Tech|Sci|Agr|Wash|Calif|Fla|Ill|Mich|Minn|Mont|Nev|Okla|Ore|Penn|Tenn|Tex|Wis|Wyo|Ariz|Ark|Colo|Conn|Del|Ga|Ind|Kan|Ky|La|Me|Md|Mass|Mo|Neb|Vt|Ala|Alas|Cal|No|Etc|Vol|Lt|Col|Capt|Maj|Gov|Cmdr|Supt|Dist|Eng|Agcy|Dept|Depts|Cos|CoS|LA|LD|LC|Jr|Sr|Jun|B|C|D|E|F|G|H|I|J|K|L|M|N|O|P|Q|R|S|T|U|V|W|X|Y|Z|A)"
ROLE_START = r"(?:Legislative|Legis\.?|Leg\.?|Chief|Deputy|Dep\.?|Dpty\.?|Staff|Senior|Sr\.?|Counsel|Cnsl|Chf|Professional|Prof\.?|Press|Communications?|Comms?|Scheduler|Policy|Intern|Field|District|Special|Health|Military|General|LA|LD|LC|COS|CoS|Cos|MLA|PSM|Director|Dir\.?|Clerk|Research|Fellow|Associate|Assoc\.?|Assistant|Asst\.?|Executive|Exec\.?|Floor|Administrative|Office Manager|Projects?|Economic|Tax|Trade|Energy|Appropriations|Approps?|Member Services|Coalitions|Advance|Regional|Political|National|Foreign|Defense|Agriculture|Environmental|Education|Transportation|Labor|Budget|Health|Judiciary|Investigator|Analyst|Speechwriter|Sched|Intrn|Paid|Summer|Confidential|Personal|Comm|Dir|Mgr|Aide|Caseworker|Liaison|Systems|Correspondent|Scheduling|Outreach|Legal|Law|Constituent|Deputy|Minority|Majority|Democratic|Republican)"
OFFICE_START = r"(?:Rep\.?|Sen\.?|Senator|Representative|Congress(?:man|woman)|Office|House|Senate|U\.?S\.?|US|Former|Fmr|Speaker|Majority|Minority|Chairman|Committee|Cmte|Comm|Subcommittee|Joint|Select)"
_split_year = re.compile(r"(?<=\d{4})[\s,]+(?=%s\b)" % ROLE_START)
_split_yrparen = re.compile(r"(?<=\d\))[\s,;]+(?=(?:%s|%s)\b)" % (ROLE_START, OFFICE_START))
_split_yr2 = re.compile(r"(?<=\b\d{2})[\s,]+(?=%s\b)(?!\d)" % ROLE_START)

def _has_office(s):
    return bool(MEMBER_RE.search(s)) or bool(committee_refs(s))
def _first_office_pos(s):
    ps=[]
    m=MEMBER_RE.search(s)
    if m: ps.append(m.start())
    for k,ch,rx in COMMITTEE_RE:
        m=rx.search(s)
        if m: ps.append(m.start())
    return min(ps) if ps else None
def _first_role_pos(s):
    ps=[m.start() for r,rx in ROLE_RE if r!='member' for m in [rx.search(s)] if m]
    return min(ps) if ps else None

def split_segments(text):
    t = norm(text)
    t = re.sub(r"\b(Sen|Rep|Sens|Reps|Cong)\.(?=[A-Z])", r"\1. ", t)
    t = re.sub(r"\b(Rep|Sen)(?=[A-Z][a-z])", r"\1 ", t)
    t = t.replace(" -- ", " - ").replace("--", " - ")
    t = re.sub(r"\b(%s)\." % ABBREV, lambda m: m.group(0)[:-1] + "․", t)
    parts = re.split(r";|\s//\s|\s\|\s|\n|(?<=[a-z\)\d]{1})\.\s+(?=(?:%s|%s)\b)" % (ROLE_START, OFFICE_START), t)
    pieces=[]
    for p in parts:
        p = p.replace("․", ".")
        for q in _split_year.split(p):
            for r in _split_yrparen.split(q):
                pieces.append(r)
    out=[]
    for p in pieces:
        p=p.strip(" ,.-")
        if not p: continue
        # comma-chunk pass: "Role - Office, Role - Office, ..."
        chunks=[c for c in re.split(r",\s+", p)]
        cur=[]
        for c in chunks:
            cs=" , ".join(cur) if cur else ""
            if cur and re.match(r"^(?:and\s+|&\s+)?%s\b" % ROLE_START, c) and _has_office(cs) and _first_role_pos(cs) is not None and not (_first_office_pos(cs) is not None and _first_office_pos(cs) < _first_role_pos(cs)):
                out.append(", ".join(cur)); cur=[c]
            else:
                cur.append(c)
        if cur: out.append(", ".join(cur))
    seen=set(); res=[]
    for s in out:
        s=s.strip(" ,.-")
        k=re.sub(r"[^a-z0-9]", "", s.lower())
        if k and k not in seen:
            seen.add(k); res.append(s)
    return res

_BAD_NAME = re.compile(r"^(?:[A-Z]{2,}|[RDI]-[A-Z]{2}|[A-Z]{2}-\d+|\d+.*)$")
def _valid_name(name):
    if not name or len(name) < 3: return False
    toks=name.split()
    if all(t.lower().strip('.') in STOPWORDS for t in toks): return False
    if _BAD_NAME.match(name.replace(' ','')) and len(name) <= 4: return False
    if re.search(r"\b(committee|cmte|comm|subcommittee|caucus|conference|office|ofc|staff)\b", name, re.I): return False
    if re.fullmatch(r"[A-Z]{3,}", name): return False
    return True

_old_member_refs = member_refs
def member_refs(seg):
    refs=[]
    for ch,name,raw in _old_member_refs(seg):
        name=re.sub(r"\.$","",name).strip()
        # name followed directly by a committee word means it was a committee, not a person
        after = seg[seg.find(raw)+len(raw):seg.find(raw)+len(raw)+12] if raw in seg else ""
        if re.match(r"\s*(Cmte|Committee|Comm\b|Com\b|Ctte|Subcommittee|Subcomm)", after, re.I): continue
        if raw.strip().startswith('(') and re.fullmatch(r"\(?[A-Z]{2,}\)?", raw.strip()): continue
        if not _valid_name(name): continue
        refs.append((ch,name,raw))
    # parenthesised list "(Murray, Daschle)"
    if not refs:
        for m in re.finditer(r"\(([A-Z][a-zA-Z'\-]+(?:,\s*[A-Z][a-zA-Z'\-]+)+)\)", seg):
            for nm in m.group(1).split(','):
                nm=clean_name(nm)
                if _valid_name(nm): refs.append((None, nm, m.group(0)))
    if not refs:
        m=re.search(r"\boffice of (?:the\s+)?([A-Z][a-zA-Z'\-]+(?:\s+[A-Z]\.)?(?:\s+[A-Z][a-zA-Z'\-]+){0,2})(?![a-z])", seg, re.I)
        if m:
            name=clean_name(m.group(1))
            if _valid_name(name) and name.split()[0].lower() not in STOPWORDS: refs.append((None, name, m.group(0)))
    return refs

_old_committee_refs = committee_refs
def committee_refs(seg):
    s=seg
    gate = re.search(r"\b(house|senate|hse|u\.?s\.? house|u\.?s\.? senate|sen\.?|h\.?)\s+(foreign|help|appropriations|approps?|aprop|epw|energy|finance|judiciary|banking|commerce|armed|agriculture|ag\b|budget|rules|small|veterans|homeland|intelligence|natural|oversight|science|ways|transportation|education|financial|ethics|indian|aging|t&i|e&c|resources|interior|for rel)", s, re.I)
    refs = _old_committee_refs(s if (re.search(r"\b(committee|cmte|comm\.?|com\b|cmt|ctte|comm on|subcomm|subcmte|sub\.?\s*cmte|subcommittee|hasc|sasc|help|hpsci|ssci|sfrc|hfac|hfsc|hsgac|senr|epw|approps?|e&c|t&i|ways|committees|staff|counsel|clerk|fellow|intern|analyst|director|svac|hvac|cha\b|comm\b)", s, re.I) or gate) else "")
    if gate and not refs:
        refs = _old_committee_refs(s + " committee")
    keys={r[1] for r in refs}
    out=[]
    for r in refs:
        k=r[1]
        if k=='natural_resources' and 'energy_natural_resources' in keys: continue
        if k=='education_workforce' and 'help' in keys: continue
        if k=='homeland_security' and 'hsgac' in keys: continue
        if k=='commerce' and 'energy_commerce' in keys: continue
        if k=='energy_natural_resources' and 'energy_commerce' in keys and not re.search(r"natural", s, re.I): continue
        if k=='rules' and 'house_administration' in keys and not re.search(r"rules", s, re.I): continue
        out.append(r)
    # subcommittee on energy (House) -> energy_commerce
    if re.search(r"subcommittee on energy\b|energy subcommittee", s, re.I) and re.search(r"house", s, re.I) and not any(r[1] in ('energy_commerce','energy_natural_resources','science') for r in out):
        out.append(('house','energy_commerce','Subcommittee on Energy'))
    return out

def _last(name):
    toks=[t for t in re.sub(r"[.,]", " ", name).split() if t]
    return toks[-1].lower() if toks else ''

def parse(text, person=None):
    links=[]
    plast = _last(person) if person else None
    for seg in split_segments(text):
        roles=roles_in(seg)
        y0,y1=parse_years(seg)
        mrefs=member_refs(seg)
        crefs=committee_refs(seg)
        is_exec = bool(EXEC_RE.search(seg)) and not mrefs and not crefs
        if mrefs or crefs:
            staff_roles=[r for r in roles if r!='member']
            for ch,name,raw in mrefs:
                if plast and _last(name)==plast and (len(name.split())==1 or not person or name.split()[0][0].lower()==person.split()[0][0].lower()):
                    links.append(dict(role='member', otype='member', chamber=ch, key='self', raw=raw, seg=seg, y0=y0, y1=y1))
                    continue
                for r in (staff_roles or ['other']):
                    links.append(dict(role=r, otype='member', chamber=ch, key=name.lower(), raw=raw, seg=seg, y0=y0, y1=y1))
            for ch,k,raw in crefs:
                for r in (staff_roles or ['other']):
                    links.append(dict(role=r, otype='committee', chamber=ch, key=k, raw=raw, seg=seg, y0=y0, y1=y1))
        elif 'member' in roles:
            ch = 'senate' if re.search(r"senat", seg, re.I) else ('house' if re.search(r"rep|congress|house", seg, re.I) else None)
            links.append(dict(role='member', otype='member', chamber=ch, key='self', raw=seg, seg=seg, y0=y0, y1=y1))
        elif is_exec:
            links.append(dict(role='exec', otype='exec', chamber=None, key=None, raw=seg, seg=seg, y0=y0, y1=y1))
        else:
            for ch,k in leadership_refs(seg):
                for r in roles:
                    links.append(dict(role=r, otype='leadership', chamber=ch, key=k, raw=seg, seg=seg, y0=y0, y1=y1))
    return links

# ---- round 3 fixes ----
STOPWORDS |= {'rep','sen','sens','reps','cong','president','executive','secretariat','white','subcom','subcomittee','cjs','thud','interior','defense','labor','energy','water','commerce','justice','science','homeland','transportation','agriculture','veterans','military','construction'}
OTHER_RE = re.compile(r"\b(intern(ship)?|staff\s*ass(istan)?t|staff asst|staf ass|press|communications?|comms?\b|comm dir|scheduler|scheduling|correspondent|corresp|\blc\b|field rep|district|office manager|fellow|clerk|research|floor|advisor|adviser|advsr|liaison|caseworker|speechwriter|executive ass(istan)?t|special ass(istan)?t|coordinator|outreach|systems|receptionist|\baide\b|employee|staffer|parliamentarian|analyst|economist|investigator|counselor|secretary|projects? dir|office of (the )?(speaker|majority|minority|whip|leader)|director of (floor|operations|scheduling|outreach|member services))", re.I)
LA_STRIP = re.compile(r"\b(leg(islative|is\.?|\.)?\s*(ass(istan)?t|asst|aide|aid|staff|fellow|analyst|ass't|counsel)\.?|military leg\w*\s*ass\w*|mla\b|(health|economic|tax|trade|energy|defense|policy)\s+(policy\s+)?(advis[eo]r|director|dir\.?|aide|analyst|counsel|adv\.?)|policy (advis[eo]r|director|dir\.?|aide|analyst|counsel|adv\b)|legislative counsel|legislative staff|leg staff)", re.I)
def roles_in(seg):
    found=[]
    s=seg
    for r, rx in ROLE_RE:
        if r=='other': continue
        if rx.search(s): found.append(r)
    if 'dcos' in found and 'cos' in found:
        t = re.sub(r"\b(dep(uty|\.|t|ty)?\.?|dpty\.?)\s*(chief[\s-]*of[\s-]*st(a)?ff|cos\b|c\.o\.s\.|chief\b|ch\.?\s*of\s*staff)|\bd\.?c\.?o\.?s\.?\b", "", s, flags=re.I)
        if not ROLE_RE[1][1].search(t): found.remove('cos')
    if 'sd' in found and 'ld' in found and not re.search(r"\bleg", s, re.I): found.remove('ld')
    if 'ps' in found and 'ld' in found and re.search(r"prof", s, re.I) and not re.search(r"leg", s, re.I): found.remove('ld')
    if 'counsel' in found and re.search(r"counsel\b|cnsl|\bcoun\.|\bg\.?c\.?\b|parliamentarian|law clerk", s, re.I) is None: found.remove('counsel')
    stripped = LA_STRIP.sub(" ", s)
    stripped = re.sub(r"\b(press|communications?)\s+(secretary|director|dir\.?|assistant|asst\.?)", " PRESSROLE ", stripped, flags=re.I)
    if OTHER_RE.search(stripped) or 'PRESSROLE' in stripped:
        found.append('other')
    return found or ['other']

# tighten a few committee patterns
for i,(k,ch,rx) in enumerate(COMMITTEE_RE):
    if k=='intelligence':
        COMMITTEE_RE[i]=(k,ch,re.compile(r"\b(hpsci|ssci|(select |permanent select )?committee on intelligence|intelligence committee|intelligence \(select\)|house intelligence|senate intelligence|intelligence cmte|intel committee|intel cmte)\b", re.I))
    if k=='veterans':
        COMMITTEE_RE[i]=(k,ch,re.compile(r"\b(veterans?'?\s*affairs\s*(committee|cmte|comm|subcommittee)|veterans'?\s*(committee|cmte)|house va committee|senate va committee|hvac|svac|house veterans|senate veterans|committee on veterans)", re.I))
for r,rx in list(ROLE_RE):
    pass
ROLE_RE[:] = [(r, (re.compile(r"\b(prof(essional|\.|f)?\s*(staf(f)?|stf)\b|psm\b|professional staffer|pro\.?\s*staffer|prof staf mem|(committee|cmte)\s+staff\b(?!\s*(dir|drctr))|associate staff)", re.I) if r=='ps' else rx)) for r,rx in ROLE_RE]
ROLE_RE[:] = [(r, (re.compile(r"\b(leg(islative|is\.?|\.)?\s*(ass(istan)?t|asst|aide|aid|staff|fellow|analyst|ass't)\.?|l\.?a\.?\b|mla\b|mil\.?\s*leg|military leg|policy (advis[eo]r|director|dir\.?|aide|analyst|counsel|adv\b)|legislative staff|leg staff|policy\s*adv|policy dir|health (policy|la)|economic policy|tax (policy|advisor)|appropriations (associate|director|staff)|approp\.? associate|legislative rep|legis\.? ass\w*|legislative ass\w*|leg\.? ass\w*)", re.I) if r=='la' else rx)) for r,rx in ROLE_RE]

_old_norm = norm
def norm(s):
    t=_old_norm(s)
    t=re.sub(r"\)\.(?=[A-Z])", "). ", t)
    t=re.sub(r"([a-z])(Rep\.|Sen\.|Senator |Congressman )", r"\1 \2", t)
    t=re.sub(r"\)(?=[A-Z][a-z])", ") ", t)
    return t

_CAMEL_KEEP = re.compile(r"^(Mc|Mac|De|Di|La|Le|Lo|Del|Van|Von|Des|Las|Los|Fitz|O'|D'|St|San|Da)")
def _fix_name(name):
    name = re.sub(r"([a-z])\.([A-Z])", r"\1 \2", name)
    def sp(m):
        a=m.group(1); b=m.group(2)
        return a+" "+b
    toks=[]
    for tok in name.split():
        if _CAMEL_KEEP.match(tok): toks.append(tok); continue
        m=re.match(r"^([A-Z][a-z]{2,})([A-Z][a-z]+)$", tok)
        toks.append(m.group(1)+" "+m.group(2) if m else tok)
    name=" ".join(toks)
    name=re.sub(r"^[RDI]-", "", name)
    return name.strip(" ,.-")

_prev_member_refs = member_refs
def member_refs(seg):
    out=[]
    for ch,name,raw in _prev_member_refs(seg):
        name=_fix_name(name)
        if any(re.fullmatch(r"[A-Z]{3,}", t) for t in name.split()): continue
        if re.search(r"\b(white house|house|senate|subcom\w*|president|secretariat|department|dept)\b", name, re.I): continue
        if not _valid_name(name): continue
        out.append((ch,name,raw))
    return out

_prev_parse = parse
def parse(text, person=None):
    links=_prev_parse(text, person)
    # dedupe by (role, otype, last name), keep the longest key
    best={}
    for l in links:
        k=(l['role'], l['otype'], _last(l['key']) if l['otype']=='member' and l['key'] else l['key'])
        if k not in best or len(l['key'] or '')>len(best[k]['key'] or ''):
            best[k]=l
    return list(best.values())

# ---- round 4: stopword cleanup, initials, carry-forward of office-first segments ----
_STATES = {'ca','tx','ny','fl','pa','il','oh','mi','ga','nc','va','wa','ma','md','co','az','mn','wi','mo','tn','in','la','al','ky','sc','or','ok','ct','ia','ms','ar','ut','ks','nv','nm','ne','wv','id','hi','me','nh','ri','mt','de','sd','nd','ak','vt','wy','dc','bill','r','d','i'}
STOPWORDS -= _STATES
_prev_clean = clean_name
def clean_name(n):
    n = n.strip(" ,.-")
    n = re.sub(r"\s*\((?:[A-Z]{1,2}[-–]?\s?\d{0,2}|[RDI][-–]\s?[A-Z][A-Za-z]{1,5}\.?(?:[-–]\d+)?|\d+-[A-Za-z]+|Ret\.?|retired|[A-Z]{2})\)", "", n)
    n = re.sub(r",\s*[A-Z]{2}(?:-\d+)?$", "", n)
    toks = n.split(); out=[]
    for i,t in enumerate(toks):
        tl = t.lower().strip(".,")
        if re.fullmatch(r"(?:[A-Z]\.?){1,3}", t): out.append(t); continue
        if tl in STOPWORDS and not (tl in ('de','la','van','von','der','del','di','da') and i+1 < len(toks) and toks[i+1][:1].isupper()):
            break
        if re.fullmatch(r"[A-Z]{2}", t) and i>0: break
        out.append(t)
    name = " ".join(out).strip(" ,.-")
    name = re.sub(r"\s+(Jr\.?|Sr\.?|III|II|IV)$", "", name).strip(" ,.-")
    return name

_prev_parse2 = parse
def parse(text, person=None):
    links=[]
    plast = _last(person) if person else None
    carry=None
    for seg in split_segments(text):
        roles=roles_in(seg)
        y0,y1=parse_years(seg)
        mrefs=member_refs(seg)
        crefs=committee_refs(seg)
        is_exec = bool(EXEC_RE.search(seg)) and not mrefs and not crefs
        if not (mrefs or crefs) and not is_exec and carry and 'member' not in roles and len(seg) < 60:
            mrefs, crefs = carry
        elif mrefs or crefs:
            op=_first_office_pos(seg); rp=_first_role_pos(seg)
            carry = (mrefs, crefs) if (rp is None or (op is not None and op < rp)) else None
        else:
            carry=None
        if mrefs or crefs:
            staff_roles=[r for r in roles if r!='member']
            for ch,name,raw in mrefs:
                if plast and _last(name)==plast and (len(name.split())==1 or not person or name.split()[0][0].lower()==person.split()[0][0].lower()):
                    links.append(dict(role='member', otype='member', chamber=ch, key='self', raw=raw, seg=seg, y0=y0, y1=y1)); continue
                for r in (staff_roles or ['other']):
                    links.append(dict(role=r, otype='member', chamber=ch, key=name.lower(), raw=raw, seg=seg, y0=y0, y1=y1))
            for ch,k,raw in crefs:
                for r in (staff_roles or ['other']):
                    links.append(dict(role=r, otype='committee', chamber=ch, key=k, raw=raw, seg=seg, y0=y0, y1=y1))
        elif 'member' in roles:
            ch = 'senate' if re.search(r"senat", seg, re.I) else ('house' if re.search(r"rep|congress|house", seg, re.I) else None)
            links.append(dict(role='member', otype='member', chamber=ch, key='self', raw=seg, seg=seg, y0=y0, y1=y1))
        elif is_exec:
            links.append(dict(role='exec', otype='exec', chamber=None, key=None, raw=seg, seg=seg, y0=y0, y1=y1))
        else:
            for ch,k in leadership_refs(seg):
                for r in roles:
                    links.append(dict(role=r, otype='leadership', chamber=ch, key=k, raw=seg, seg=seg, y0=y0, y1=y1))
    best={}
    for l in links:
        k=(l['role'], l['otype'], _last(l['key']) if l['otype']=='member' and l['key'] else l['key'])
        if k not in best or len(l['key'] or '')>len(best[k]['key'] or ''): best[k]=l
    return list(best.values())
