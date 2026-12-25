---
title: Names, input, and a function
order: 2
minutes: 10
tags: [basics, functions]
hero:
  line: "Give a value a name, then use it twice"
stdin:
  - Aryan
starter: |
  # 1. Finish the function so it returns a greeting.
  def greet(name):
      return "Hello, " + name + "!"

  # 2. Ask for a name, then print the greeting.
  name = input("What is your name? ")
  print(greet(name))
solution: |
  def greet(name):
      return "Hello, " + name + "!"

  name = input("What is your name? ")
  print(greet(name))
checks:
  - name: greet() builds the greeting from the name it is given
    kind: python
    code: |
      assert greet("Aryan") == "Hello, Aryan!", "greet('Aryan') should return 'Hello, Aryan!'"
      assert greet("Katie") == "Hello, Katie!", "greet() should use whatever name it is handed, not a fixed one"
  - name: The program prints the greeting for the name it read
    kind: output_contains
    value: "Hello, Aryan!"
---

## A name for a value

A variable is a name you give to a value so you can use it again without retyping it. Here is one, and then the same value used twice:

```python
name = "Aryan"
print("Hello, " + name)
print(name + " is learning Python")
```

The `+` between two strings glues them together. That is the whole trick behind the greeting you are about to write.

## A function is a name for work

```python
def greet(name):
    return "Hello, " + name + "!"
```

`def` says you are defining a function. `name` in the brackets is what it takes in, and `return` is what it hands back. Nothing prints here: a function that returns is a machine you can use, and printing is a separate decision.

## Reading from the person using it

```python
name = input("What is your name? ")
```

`input` waits for a line of typing and gives it back as text. In this lesson the typing is already supplied for you, so the lesson runs the same way every time.

## Assignment

1. Press [[Run]]. It already works. Read the output and find the two pieces: the prompt it printed, and the greeting.
2. Break it on purpose: change `greet` so it returns `"Hello!"` with no name. Press [[Run]] again and watch the greeting lose the name.
3. Put the name back. Then press [[Submit|gold]] to check both that `greet` works for any name and that the program prints the greeting it built.

> The checks call `greet` with names that are not yours. That is the point of a function: it has to work for input it has never seen.
