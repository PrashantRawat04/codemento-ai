# CodeMento learning notes

## Debugging with compiler messages
Read the first compiler or runtime error carefully. Locate its line, check the token immediately before the reported position, and make one small change at a time. A syntax error often points just after the character that caused it.

## Hash maps and Two Sum
For each value x, look for target - x in a map of values already visited. If the complement exists, return both indices. Otherwise store x and its index. This takes O(n) expected time and O(n) extra space.

## Two pointers
When reversing a sequence in place, start one index at each end. Swap their elements, move the left index forward and the right index backward, and stop when they meet. This takes O(n) time and O(1) extra space.

## Beginner problem solving
Restate the input and output, walk through one example by hand, and identify edge cases before coding. Start with a direct solution. Then analyze its time and memory costs and improve it only when needed.
