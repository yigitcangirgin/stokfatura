namespace StokFatura.Domain;

public static class TaxNumbers
{
    public static bool IsValid(string? value)
    {
        if (string.IsNullOrEmpty(value) || !value.All(char.IsAsciiDigit))
        {
            return false;
        }

        var digits = value.Select(c => c - '0').ToArray();
        return digits.Length switch
        {
            10 => IsValidVkn(digits),
            11 => IsValidTckn(digits),
            _ => false
        };
    }

    private static bool IsValidVkn(int[] d)
    {
        var sum = 0;
        for (var i = 0; i < 9; i++)
        {
            var v = (d[i] + 9 - i) % 10;
            var p = v * (1 << (9 - i)) % 9;
            if (v != 0 && p == 0)
            {
                p = 9;
            }
            sum += p;
        }
        return (10 - sum % 10) % 10 == d[9];
    }

    private static bool IsValidTckn(int[] d)
    {
        if (d[0] == 0)
        {
            return false;
        }
        var odd = d[0] + d[2] + d[4] + d[6] + d[8];
        var even = d[1] + d[3] + d[5] + d[7];
        var tenth = ((7 * odd - even) % 10 + 10) % 10;
        return d[9] == tenth && d[10] == d.Take(10).Sum() % 10;
    }
}
