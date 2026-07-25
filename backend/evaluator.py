import yaml
import re
import logging
from typing import Dict, Any, List, Union

logger = logging.getLogger(__name__)

def normalize_field_name(name: str) -> str:
    """Normalizes field names to lowercase without underscores to allow fuzzy mapping."""
    return name.lower().replace("_", "")

def get_log_val(log: Dict[str, Any], field: str) -> Any:
    """Retrieves a value from a log using normalized case-insensitive field matching."""
    norm_field = normalize_field_name(field)
    for k, v in log.items():
        if normalize_field_name(k) == norm_field:
            return v
    return None

def match_value(log_val: Any, rule_val: Any) -> bool:
    """
    Evaluates if a log field value matches a rule criteria.
    Supports exact matches, list-based OR matches, and wildcard strings (*).
    """
    if isinstance(rule_val, list):
        return any(match_value(log_val, item) for item in rule_val)
        
    if log_val is None:
        return False
        
    # Convert log value to string for comparison, but keep original types for exact numeric check
    log_val_str = str(log_val).strip()
    
    if isinstance(rule_val, bool):
        if isinstance(log_val, bool):
            return log_val == rule_val
        if str(log_val).lower() in ("true", "1", "yes"):
            return rule_val is True
        return rule_val is False

    if isinstance(rule_val, (int, float)):
        try:
            # Handle direct numeric match
            return float(log_val) == float(rule_val)
        except (ValueError, TypeError):
            pass

    rule_val_str = str(rule_val).strip()
    
    # Sigma defaults to case-insensitive matching
    log_lower = log_val_str.lower()
    rule_lower = rule_val_str.lower()

    if rule_lower == "*":
        return True

    # Support wildcards:
    # 1. *term* -> contains
    # 2. *term -> endswith
    # 3. term* -> startswith
    if rule_lower.startswith("*") and rule_lower.endswith("*"):
        term = rule_lower[1:-1]
        return term in log_lower
    elif rule_lower.startswith("*"):
        term = rule_lower[1:]
        return log_lower.endswith(term)
    elif rule_lower.endswith("*"):
        term = rule_lower[:-1]
        return log_lower.startswith(term)
    else:
        return log_lower == rule_lower

def evaluate_selection(log: Dict[str, Any], selection_data: Any) -> bool:
    """
    Evaluates a search identifier (selection block).
    A selection block can be a dictionary of field matches, or a list of dictionaries.
    In Sigma, field maps inside a selection are ANDed together.
    If the selection is a list of maps, they are ORed.
    """
    if isinstance(selection_data, list):
        return any(evaluate_selection(log, item) for item in selection_data)
        
    if not isinstance(selection_data, dict):
        return False

    for field, rule_val in selection_data.items():
        log_val = get_log_val(log, field)
        if not match_value(log_val, rule_val):
            return False  # All fields in a selection map must match (AND logic)
            
    return True

def clean_condition(condition: str) -> str:
    """Cleans up condition string spacing and standardizes terms."""
    cond = condition.strip()
    # Normalize case of logical operators
    cond = re.sub(r"\band\b", "and", cond, flags=re.IGNORECASE)
    cond = re.sub(r"\bor\b", "or", cond, flags=re.IGNORECASE)
    cond = re.sub(r"\bnot\b", "not", cond, flags=re.IGNORECASE)
    return cond

def evaluate_condition_expression(condition_str: str, selection_results: Dict[str, bool]) -> bool:
    """
    Safely parses and evaluates a logical condition expression.
    Replaces identifiers with their boolean results and uses a safe eval block.
    """
    cond = clean_condition(condition_str)
    
    # Replace identifiers (word boundaries) with True or False
    # Identifiers can be any alphanumeric word starting with a letter, except logical keywords
    words = re.findall(r"\b[a-zA-Z][a-zA-Z0-9_]*\b", cond)
    
    # We must sort words by length descending so that subset word matches don't break
    words = sorted(list(set(words)), key=len, reverse=True)
    
    for word in words:
        if word in ("and", "or", "not"):
            continue
        # Check selection result, default to False if not defined in YAML
        result = selection_results.get(word, False)
        # Use regex to substitute whole word only
        cond = re.sub(r"\b" + re.escape(word) + r"\b", str(result), cond)
        
    # Standardize spaces
    cond = re.sub(r"\s+", " ", cond)
    
    # Safe eval environment restricted to boolean algebra
    safe_globals = {
        "True": True,
        "False": False,
    }
    # No functions, only logic
    safe_locals = {}
    
    try:
        # Check that only allowed tokens remain
        cleaned_expr = cond.replace("and", "").replace("or", "").replace("not", "").replace("(", "").replace(")", "").replace("True", "").replace("False", "").strip()
        # If there are any characters left besides spaces, it is an invalid syntax/injection attempt
        if cleaned_expr != "":
            logger.warning(f"Unsafe tokens in condition expression: '{cond}'")
            return False
            
        result = eval(cond, safe_globals, safe_locals)
        return bool(result)
    except Exception as e:
        logger.error(f"Error evaluating condition expression '{condition_str}' (compiled: '{cond}'): {e}")
        return False

def evaluate_sigma_rule(log: Dict[str, Any], rule_yaml: str) -> tuple[bool, str]:
    """
    Evaluates a single log against a Sigma rule string.
    Returns (matched, reason)
    """
    try:
        rule = yaml.safe_load(rule_yaml)
        if not rule or "detection" not in rule:
            return False, "Invalid rule structure: missing 'detection' block"
            
        detection = rule["detection"]
        
        # 1. Evaluate all search identifiers (selections)
        selection_results = {}
        for identifier, criteria in detection.items():
            if identifier == "condition":
                continue
            selection_results[identifier] = evaluate_selection(log, criteria)
            
        # 2. Evaluate condition
        condition = detection.get("condition")
        if not condition:
            return False, "Missing condition in rule detection block"
            
        # Simple condition: single identifier
        if isinstance(condition, str):
            condition = condition.strip()
            # If condition is just a single identifier and exists
            if condition in selection_results:
                matched = selection_results[condition]
                reason = f"Selection '{condition}' was {matched}"
                return matched, reason
            else:
                # Compound expression
                matched = evaluate_condition_expression(condition, selection_results)
                reasons = [f"'{k}': {v}" for k, v in selection_results.items()]
                reason = f"Condition '{condition}' evaluated to {matched}. ({', '.join(reasons)})"
                return matched, reason
        else:
            return False, "Unsupported condition type (must be string)"
            
    except yaml.YAMLError as ye:
        return False, f"YAML syntax error: {ye}"
    except Exception as e:
        return False, f"Evaluation error: {e}"
