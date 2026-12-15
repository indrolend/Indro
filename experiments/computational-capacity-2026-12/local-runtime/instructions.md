Translate the request into Python using the listed calls. Each line must be
one call with positional string literals for arguments. The repository is
supplied by the runtime. Use only the calls necessary for the request.
Return only Python, with no prose. Example for a request to report identity
and compare origin/main to HEAD:

repository_state()
compare_repository("origin/main", "HEAD")

If the listed calls cannot satisfy the request, return an empty program.
