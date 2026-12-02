# dekho-git-diff

A local review screen for the git changes in one repo. It can stage and unstage whole files. "Dekho" is Bangla for "look".

## Language

### Sources of a diff

**Changes**:
Every edit in the repo that is not in a commit yet. It holds the Staged and the Unstaged groups.
_Avoid_: Working copy, local changes, status

**Staged**:
The edits in the index that are not in `HEAD` yet.
_Avoid_: Cached, added

**Unstaged**:
The edits in the working tree that are not in the index, plus the Untracked files.
_Avoid_: Modified, dirty

**Untracked**:
A new file in the working tree that git does not know yet.
_Avoid_: New file, unversioned

**Branch compare**:
The edits on the Head branch since it left the Base branch (three-dot compare).
_Avoid_: Branch diff, PR diff

**Base**:
The branch that Branch compare starts from.
_Avoid_: Target, from

**Head**:
The branch whose edits Branch compare shows.
_Avoid_: Source, compare, to

### Review

**Review**:
A person reads the edits. A Review never changes the repo.
_Avoid_: Approve, check

**Viewed**:
The mark that a person puts on one file after they read it. The mark goes away when the file's edits change.
_Avoid_: Done, read, seen
