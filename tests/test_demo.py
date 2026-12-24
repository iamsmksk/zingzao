"""The demo shows the stable split as Team A against Team B (MM-18)."""

import support as s


def test_mm18_demo_prints_team_a_and_team_b(capsys):
    s.load("stable")  # the demo cannot show the stable split before it exists

    s.load("demo").main()

    output = capsys.readouterr().out
    assert "Team A" in output
    assert "Team B" in output
    assert output.index("Team A") < output.index("Team B")
