import Calculator from '../Calculator';

describe('Calculator', () => {
  let calc: Calculator;

  beforeEach(() => {
    calc = new Calculator();
  });

  describe('addition', () => {
    test('positive numbers', () => {
      expect(calc.add(2, 3)).toBe(5);
      expect(calc.add(100, 200)).toBe(300);
    });

    test('negative numbers', () => {
      expect(calc.add(-1, -2)).toBe(-3);
      expect(calc.add(-5, -7)).toBe(-12);
    });

    test('mixed signs', () => {
      expect(calc.add(5, -3)).toBe(2);
      expect(calc.add(-5, 3)).toBe(-2);
    });

    test('zeros', () => {
      expect(calc.add(0, 0)).toBe(0);
      expect(calc.add(5, 0)).toBe(5);
      expect(calc.add(0, 5)).toBe(5);
    });

    test('floating-point values', () => {
      expect(calc.add(1.5, 2.3)).toBeCloseTo(3.8);
      expect(calc.add(0.1, 0.2)).toBeCloseTo(0.3);
    });
  });

  describe('subtraction', () => {
    test('positive numbers', () => {
      expect(calc.subtract(5, 3)).toBe(2);
      expect(calc.subtract(100, 50)).toBe(50);
    });

    test('negative numbers', () => {
      expect(calc.subtract(-1, -2)).toBe(1);
      expect(calc.subtract(-5, -7)).toBe(2);
    });

    test('mixed signs', () => {
      expect(calc.subtract(5, -3)).toBe(8);
      expect(calc.subtract(-5, 3)).toBe(-8);
    });

    test('zeros', () => {
      expect(calc.subtract(0, 0)).toBe(0);
      expect(calc.subtract(5, 0)).toBe(5);
      expect(calc.subtract(0, 5)).toBe(-5);
    });

    test('floating-point values', () => {
      expect(calc.subtract(2.5, 1.2)).toBeCloseTo(1.3);
    });
  });

  describe('multiplication', () => {
    test('positive numbers', () => {
      expect(calc.multiply(2, 3)).toBe(6);
      expect(calc.multiply(5, 4)).toBe(20);
    });

    test('negative numbers', () => {
      expect(calc.multiply(-2, -3)).toBe(6);
      expect(calc.multiply(-2, 3)).toBe(-6);
    });

    test('zeros', () => {
      expect(calc.multiply(5, 0)).toBe(0);
      expect(calc.multiply(0, 5)).toBe(0);
    });

    test('floating-point values', () => {
      expect(calc.multiply(1.5, 2)).toBe(3);
      expect(calc.multiply(0.1, 0.2)).toBeCloseTo(0.02);
    });

    test('identity', () => {
      expect(calc.multiply(7, 1)).toBe(7);
      expect(calc.multiply(1, 7)).toBe(7);
    });
  });

  describe('division', () => {
    test('normal division', () => {
      expect(calc.divide(6, 3)).toBe(2);
      expect(calc.divide(10, 2)).toBe(5);
    });

    test('negative numbers', () => {
      expect(calc.divide(-6, 3)).toBe(-2);
      expect(calc.divide(6, -3)).toBe(-2);
    });

    test('float results', () => {
      expect(calc.divide(1, 3)).toBeCloseTo(0.333333);
      expect(calc.divide(7, 2)).toBe(3.5);
    });

    test('division by zero throws error', () => {
      expect(() => calc.divide(5, 0)).toThrow('Division by zero is not allowed');
      expect(() => calc.divide(0, 0)).toThrow('Division by zero is not allowed');
    });
  });

  describe('power', () => {
    test('basic exponents', () => {
      expect(calc.power(2, 3)).toBe(8);
      expect(calc.power(3, 2)).toBe(9);
    });

    test('zero exponent', () => {
      expect(calc.power(5, 0)).toBe(1);
      expect(calc.power(100, 0)).toBe(1);
    });

    test('negative exponent', () => {
      expect(calc.power(2, -1)).toBe(0.5);
      expect(calc.power(10, -2)).toBeCloseTo(0.01);
    });

    test('fractional exponent', () => {
      expect(calc.power(9, 0.5)).toBe(3);
      expect(calc.power(4, 0.5)).toBe(2);
    });
  });

  describe('modulo', () => {
    test('basic remainder', () => {
      expect(calc.modulo(7, 3)).toBe(1);
      expect(calc.modulo(10, 3)).toBe(1);
    });

    test('negative dividend', () => {
      expect(calc.modulo(-7, 3)).toBe(-1); // JS % semantics
    });

    test('modulo by zero throws error', () => {
      expect(() => calc.modulo(5, 0)).toThrow('Modulo by zero is not allowed');
    });
  });

  describe('squareRoot', () => {
    test('perfect squares', () => {
      expect(calc.squareRoot(9)).toBe(3);
      expect(calc.squareRoot(16)).toBe(4);
      expect(calc.squareRoot(25)).toBe(5);
    });

    test('non-perfect squares', () => {
      expect(calc.squareRoot(2)).toBeCloseTo(Math.sqrt(2));
      expect(calc.squareRoot(3)).toBeCloseTo(Math.sqrt(3));
    });

    test('square root of zero', () => {
      expect(calc.squareRoot(0)).toBe(0);
    });

    test('negative input throws error', () => {
      expect(() => calc.squareRoot(-1)).toThrow('Cannot calculate square root of a negative number');
      expect(() => calc.squareRoot(-5)).toThrow('negative');
    });
  });

  describe('input validation', () => {
    test('add throws TypeError for non-number arguments', () => {
      expect(() => calc.add('2' as any, 3)).toThrow(TypeError);
      expect(() => calc.add(2, null as any)).toThrow(TypeError);
      expect(() => calc.add(undefined as any, 3)).toThrow(TypeError);
      expect(() => calc.add({} as any, 3)).toThrow(TypeError);
      expect(() => calc.add([] as any, 3)).toThrow(TypeError);
    });

    test('subtract throws TypeError for non-number arguments', () => {
      expect(() => calc.subtract('2' as any, 3)).toThrow(TypeError);
      expect(() => calc.subtract(2, '3' as any)).toThrow(TypeError);
    });

    test('multiply throws TypeError for non-number arguments', () => {
      expect(() => calc.multiply('2' as any, 3)).toThrow(TypeError);
      expect(() => calc.multiply(2, null as any)).toThrow(TypeError);
    });

    test('divide throws TypeError for non-number arguments', () => {
      expect(() => calc.divide('2' as any, 3)).toThrow(TypeError);
      expect(() => calc.divide(2, undefined as any)).toThrow(TypeError);
    });

    test('power throws TypeError for non-number arguments', () => {
      expect(() => calc.power('2' as any, 3)).toThrow(TypeError);
      expect(() => calc.power(2, '3' as any)).toThrow(TypeError);
    });

    test('modulo throws TypeError for non-number arguments', () => {
      expect(() => calc.modulo('2' as any, 3)).toThrow(TypeError);
      expect(() => calc.modulo(2, '3' as any)).toThrow(TypeError);
    });

    test('squareRoot throws TypeError for non-number arguments', () => {
      expect(() => calc.squareRoot('9' as any)).toThrow(TypeError);
      expect(() => calc.squareRoot(null as any)).toThrow(TypeError);
      expect(() => calc.squareRoot(undefined as any)).toThrow(TypeError);
    });
  });

  describe('history tracking', () => {
    test('operations are recorded', () => {
      calc.add(2, 3);
      calc.multiply(4, 5);
      const history = calc.getHistory();
      expect(history).toHaveLength(2);
      expect(history[0]).toBe('2 + 3 = 5');
      expect(history[1]).toBe('4 * 5 = 20');
    });

    test('getHistory returns a copy', () => {
      calc.add(1, 2);
      const history = calc.getHistory();
      history.push('tampered');
      expect(calc.getHistory()).toHaveLength(1);
    });
  });

  describe('clear', () => {
    test('resets history', () => {
      calc.add(1, 2);
      calc.multiply(3, 4);
      expect(calc.getHistory()).toHaveLength(2);
      calc.clear();
      expect(calc.getHistory()).toEqual([]);
    });

    test('resets current value', () => {
      calc.startWith(10);
      calc.clear();
      expect(calc.currentValue).toBeNull();
    });
  });

  describe('chain operations', () => {
    test('sequential operations on running total', () => {
      const result = calc.startWith(10)
        .chainAdd(5)
        .chainMultiply(2)
        .chainSubtract(3)
        .result();
      // 10 + 5 = 15, 15 * 2 = 30, 30 - 3 = 27
      expect(result).toBe(27);
    });

    test('chain operations are recorded in history', () => {
      calc.startWith(10).chainAdd(5).chainMultiply(2);
      const history = calc.getHistory();
      expect(history).toHaveLength(3);
      expect(history[0]).toBe('Start with 10');
      expect(history[1]).toBe('10 + 5 = 15');
      expect(history[2]).toBe('15 * 2 = 30');
    });

    test('currentValue getter works', () => {
      expect(calc.currentValue).toBeNull();
      calc.startWith(5);
      expect(calc.currentValue).toBe(5);
      calc.chainAdd(3);
      expect(calc.currentValue).toBe(8);
    });
  });

  describe('edge cases', () => {
    test('Infinity inputs', () => {
      expect(calc.add(Infinity, 5)).toBe(Infinity);
      expect(calc.add(-Infinity, 5)).toBe(-Infinity);
      expect(calc.multiply(Infinity, 2)).toBe(Infinity);
    });

    test('NaN inputs', () => {
      expect(calc.add(NaN, 5)).toBeNaN();
      expect(calc.multiply(NaN, 5)).toBeNaN();
    });

    test('0 * Infinity is NaN', () => {
      expect(calc.multiply(0, Infinity)).toBeNaN();
    });
  });

  describe('multiple instances', () => {
    test('independent state between instances', () => {
      const calc1 = new Calculator();
      const calc2 = new Calculator();

      calc1.add(1, 2);
      calc2.add(10, 20);

      expect(calc1.getHistory()).toHaveLength(1);
      expect(calc2.getHistory()).toHaveLength(1);
      expect(calc1.getHistory()[0]).toBe('1 + 2 = 3');
      expect(calc2.getHistory()[0]).toBe('10 + 20 = 30');

      calc1.clear();
      expect(calc1.getHistory()).toEqual([]);
      expect(calc2.getHistory()).toHaveLength(1); // calc2 unaffected
    });

    test('independent chain state', () => {
      const calc1 = new Calculator();
      const calc2 = new Calculator();

      calc1.startWith(5).chainAdd(5);
      calc2.startWith(100).chainSubtract(50);

      expect(calc1.currentValue).toBe(10);
      expect(calc2.currentValue).toBe(50);
    });
  });
});
