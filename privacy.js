function privacyFlags(text){
 const patterns=[
 ['email',/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i],
 ['author or affiliation',/\\(?:author\w*|affil\w*|address|email|institute|thanks|orcid\w*|acknowledg\w*)\b|\\begin\{acknowledg/i],
 ['TeX comment',/(^|[^\\])%[^\n]*/m],
 ['citation key',/\\(?:[a-z]*cite[a-z]*|bibitem)\b/i],
 ['personal path',/(?:\/Users\/|\/home\/|[A-Z]:\\Users\\)/i],
 ['secret or identifier',/(?:sk-|sb_secret_|ghp_|github_pat_)[\w-]{15,}|\b\d{4}-\d{4}-\d{4}-\d{3}[\dx]\b/i],
 ['confidential marking',/\b(?:confidential|do not circulate|private draft|unpublished manuscript)\b/i]
 ];
 return patterns.filter(([,r])=>r.test(text)).map(([n])=>n);
}
